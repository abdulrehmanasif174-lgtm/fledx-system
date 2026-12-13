import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import '../providers/app_provider.dart';
import '../utils/constants.dart';

class SplashScreen extends StatefulWidget {
  final VoidCallback onAuthenticated;
  final VoidCallback onUnauthenticated;

  const SplashScreen({super.key, required this.onAuthenticated, required this.onUnauthenticated});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    final ok = await context.read<AppProvider>().restoreSession();
    if (!mounted) return;
    if (ok) {
      widget.onAuthenticated();
    } else {
      widget.onUnauthenticated();
    }
  }

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      backgroundColor: FledxColors.navy,
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('FLEDX', style: TextStyle(color: FledxColors.teal, fontSize: 38, fontWeight: FontWeight.w800, letterSpacing: 3)),
            SizedBox(height: 8),
            Text('DELIVERY SERVICE', style: TextStyle(color: FledxColors.white, fontSize: 13, letterSpacing: 2)),
            SizedBox(height: 28),
            CircularProgressIndicator(color: FledxColors.teal),
          ],
        ),
      ),
    );
  }
}

class LoginScreen extends StatefulWidget {
  final VoidCallback onSuccess;
  final VoidCallback onPending;
  final VoidCallback onGoRegister;

  const LoginScreen({super.key, required this.onSuccess, required this.onPending, required this.onGoRegister});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _riderIdCtrl = TextEditingController();
  final _pinCtrl = TextEditingController();
  bool _obscurePin = true;
  String? _error;

  Future<void> _submit() async {
    setState(() => _error = null);
    final res = await context.read<AppProvider>().login(_riderIdCtrl.text.trim(), _pinCtrl.text.trim());
    if (!mounted) return;
    if (res.success) {
      widget.onSuccess();
    } else if (res.data is Map && res.data['status'] == 'PENDING') {
      widget.onPending();
    } else {
      setState(() => _error = res.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final loading = context.watch<AppProvider>().isLoading;
    return Scaffold(
      backgroundColor: FledxColors.background,
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            padding: EdgeInsets.symmetric(horizontal: constraints.maxWidth < 360 ? 16 : 24, vertical: 20),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 480),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.all(24),
                      decoration: BoxDecoration(color: FledxColors.navy, borderRadius: BorderRadius.circular(18)),
                      child: const Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('FLEDX', style: TextStyle(color: FledxColors.teal, fontSize: 28, fontWeight: FontWeight.w800, letterSpacing: 2)),
                          SizedBox(height: 6),
                          Text('Rider Management Portal', style: TextStyle(color: FledxColors.white, fontSize: 16, fontWeight: FontWeight.w600)),
                        ],
                      ),
                    ),
                    const SizedBox(height: 24),
                    if (_error != null)
                      Container(
                        margin: const EdgeInsets.only(bottom: 16),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(color: const Color(0xFFFEE2E2), borderRadius: BorderRadius.circular(12)),
                        child: Text(_error!, style: const TextStyle(color: FledxColors.error)),
                      ),
                    TextField(controller: _riderIdCtrl, decoration: const InputDecoration(labelText: 'Rider ID (e.g. FLD-1001)')),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _pinCtrl,
                      obscureText: _obscurePin,
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        labelText: 'PIN',
                        suffixIcon: IconButton(
                          icon: Icon(_obscurePin ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                          onPressed: () => setState(() => _obscurePin = !_obscurePin),
                        ),
                      ),
                    ),
                    const SizedBox(height: 24),
                    ElevatedButton(
                      onPressed: loading ? null : _submit,
                      child: loading ? const CircularProgressIndicator(color: FledxColors.white) : const Text('Login'),
                    ),
                    const SizedBox(height: 16),
                    TextButton(onPressed: widget.onGoRegister, child: const Text('New Rider? Register Account', textAlign: TextAlign.center)),
                    TextButton(
                      onPressed: () => showDialog(
                        context: context,
                        builder: (_) => const AlertDialog(
                          title: Text('Forgot PIN'),
                          content: Text('Please contact your FLEDX Fleet Supervisor or Admin Operations to reset your PIN.'),
                        ),
                      ),
                      child: const Text('Forgot PIN / Contact Admin', textAlign: TextAlign.center, style: TextStyle(color: FledxColors.textMuted)),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class RegistrationScreen extends StatefulWidget {
  final VoidCallback onBackLogin;
  const RegistrationScreen({super.key, required this.onBackLogin});

  @override
  State<RegistrationScreen> createState() => _RegistrationScreenState();
}

class _RegistrationScreenState extends State<RegistrationScreen> {
  final _nameCtrl = TextEditingController();
  final _idCtrl = TextEditingController();
  final _mobileCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _pinCtrl = TextEditingController();
  final _confirmPinCtrl = TextEditingController();

  List<String> _projects = [], _brands = [], _owners = [], _locations = [];
  String? _project, _brand, _owner, _location, _msg;
  bool _obscure = true, _submitting = false, _ok = false;
  Uint8List? _photoBytes;
  String? _photoBase64, _photoFileName, _photoMime;

  @override
  void initState() {
    super.initState();
    _loadDropdowns();
  }

  Future<void> _loadDropdowns() async {
    final res = await context.read<AppProvider>().api.call('getDropdownData');
    if (res.success && res.data is Map) {
      setState(() {
        _projects = List<String>.from(res.data['projects'] ?? []);
        _brands = List<String>.from(res.data['bikeBrands'] ?? []);
        _owners = List<String>.from(res.data['bikeOwners'] ?? []);
        _locations = List<String>.from(res.data['workLocations'] ?? []);
      });
    }
  }

  Future<void> _pickPhoto(ImageSource source) async {
    final picker = ImagePicker();
    final xfile = await picker.pickImage(source: source, imageQuality: 80, maxWidth: 1024);
    if (xfile == null) return;
    final bytes = await xfile.readAsBytes();
    final lower = xfile.name.toLowerCase();
    final mime = lower.endsWith('.png') ? 'image/png' : (lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
    setState(() {
      _photoBytes = bytes;
      _photoBase64 = base64Encode(bytes);
      _photoFileName = xfile.name;
      _photoMime = mime;
    });
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _msg = null;
    });
    final payload = <String, dynamic>{
      'FullName': _nameCtrl.text.trim(),
      'RiderID': _idCtrl.text.trim(),
      'Mobile': _mobileCtrl.text.trim(),
      'Email': _emailCtrl.text.trim(),
      'Project': _project ?? '',
      'BikeBrand': _brand ?? '',
      'BikeOwner': _owner ?? '',
      'WorkLocation': _location ?? '',
      'PIN': _pinCtrl.text.trim(),
      'ConfirmPIN': _confirmPinCtrl.text.trim(),
    };
    if (_photoBase64 != null && _photoMime != null) {
      payload['PhotoBase64'] = _photoBase64;
      payload['PhotoMimeType'] = _photoMime;
      payload['PhotoFileName'] = _photoFileName ?? 'profile.jpg';
    }
    final res = await context.read<AppProvider>().api.call('registerRider', payload);
    setState(() {
      _submitting = false;
      _ok = res.success;
      _msg = res.message;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Rider Registration')),
      body: SafeArea(
        child: SingleChildScrollView(
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          padding: const EdgeInsets.all(16),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 520),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_msg != null)
                    Container(
                      margin: const EdgeInsets.only(bottom: 16),
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: _ok ? const Color(0xFFDCFCE7) : const Color(0xFFFEE2E2),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(_msg!, style: TextStyle(color: _ok ? FledxColors.success : FledxColors.error)),
                    ),
                  Row(
                    children: [
                      CircleAvatar(
                        radius: 30,
                        backgroundColor: FledxColors.navy,
                        backgroundImage: _photoBytes != null ? MemoryImage(_photoBytes!) : null,
                        child: _photoBytes == null ? const Icon(Icons.person, color: FledxColors.teal, size: 30) : null,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            OutlinedButton.icon(
                              onPressed: () => _pickPhoto(ImageSource.camera),
                              icon: const Icon(Icons.camera_alt_outlined, size: 18),
                              label: const Text('Click Photo'),
                            ),
                            OutlinedButton.icon(
                              onPressed: () => _pickPhoto(ImageSource.gallery),
                              icon: const Icon(Icons.photo_library_outlined, size: 18),
                              label: const Text('Gallery'),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'Full Name')),
                  const SizedBox(height: 12),
                  TextField(controller: _idCtrl, decoration: const InputDecoration(labelText: 'Rider ID')),
                  const SizedBox(height: 12),
                  TextField(controller: _mobileCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile Number')),
                  const SizedBox(height: 12),
                  TextField(controller: _emailCtrl, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email Address (Optional)')),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: _project,
                    isExpanded: true,
                    items: _projects.map((e) => DropdownMenuItem(value: e, child: Text(e, overflow: TextOverflow.ellipsis))).toList(),
                    onChanged: (v) => setState(() => _project = v),
                    decoration: const InputDecoration(labelText: 'Project'),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: _brand,
                    isExpanded: true,
                    items: _brands.map((e) => DropdownMenuItem(value: e, child: Text(e, overflow: TextOverflow.ellipsis))).toList(),
                    onChanged: (v) => setState(() => _brand = v),
                    decoration: const InputDecoration(labelText: 'Bike Brand'),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: _owner,
                    isExpanded: true,
                    items: _owners.map((e) => DropdownMenuItem(value: e, child: Text(e, overflow: TextOverflow.ellipsis))).toList(),
                    onChanged: (v) => setState(() => _owner = v),
                    decoration: const InputDecoration(labelText: 'Bike Owner'),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: _location,
                    isExpanded: true,
                    items: _locations.map((e) => DropdownMenuItem(value: e, child: Text(e, overflow: TextOverflow.ellipsis))).toList(),
                    onChanged: (v) => setState(() => _location = v),
                    decoration: const InputDecoration(labelText: 'Work Location'),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _pinCtrl,
                    obscureText: _obscure,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(
                      labelText: 'PIN',
                      suffixIcon: IconButton(icon: Icon(_obscure ? Icons.visibility : Icons.visibility_off), onPressed: () => setState(() => _obscure = !_obscure)),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(controller: _confirmPinCtrl, obscureText: _obscure, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Confirm PIN')),
                  const SizedBox(height: 20),
                  ElevatedButton(
                    onPressed: _submitting ? null : _submit,
                    child: const Text('Submit Registration'),
                  ),
                  TextButton(onPressed: widget.onBackLogin, child: const Text('Already have an account? Login')),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class PendingApprovalScreen extends StatelessWidget {
  final VoidCallback onBackLogin;
  const PendingApprovalScreen({super.key, required this.onBackLogin});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: FledxColors.background,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.hourglass_top_rounded, size: 64, color: FledxColors.warning),
                  const SizedBox(height: 16),
                  const Text(
                    'Waiting for Admin Approval',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: FledxColors.navy),
                  ),
                  const SizedBox(height: 10),
                  const Text(
                    'Your FLEDX registration is currently PENDING review. You will be able to log in once an administrator approves your account.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: FledxColors.textMuted),
                  ),
                  const SizedBox(height: 24),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(onPressed: onBackLogin, child: const Text('Back to Login')),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
