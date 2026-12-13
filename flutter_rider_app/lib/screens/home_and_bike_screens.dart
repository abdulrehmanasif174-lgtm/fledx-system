import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import '../localization/app_localizations.dart';
import '../providers/app_provider.dart';
import '../utils/constants.dart';
import '../widgets/fledx_widgets.dart';

class HomeDashboardScreen extends StatelessWidget {
  final ValueChanged<String> onOpenSection;
  const HomeDashboardScreen({super.key, required this.onOpenSection});

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final loc = AppLocalizations(provider.langCode);
    final rider = provider.currentRider;
    final bike = provider.assignedBike;

    return RefreshIndicator(
      onRefresh: provider.refreshDashboard,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(color: FledxColors.navy, borderRadius: BorderRadius.circular(18)),
            child: Row(
              children: [
                CircleAvatar(
                  radius: 26,
                  backgroundColor: FledxColors.teal,
                  child: Text((rider?.fullName ?? 'R').substring(0, 1), style: const TextStyle(color: FledxColors.navy, fontWeight: FontWeight.bold, fontSize: 20)),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${loc.t('welcome')}, ${rider?.fullName ?? ''}',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: FledxColors.white, fontSize: 17, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${rider?.riderId ?? ''} · ${rider?.status ?? ''}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: FledxColors.teal, fontSize: 13, fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${rider?.project ?? ''} · ${rider?.workLocation ?? ''}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: Colors.white70, fontSize: 12),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (bike == null)
            EmptyStateCard(icon: Icons.two_wheeler_outlined, message: loc.t('no_bike'))
          else
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: FledxColors.white,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: FledxColors.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Text(
                          '${bike.bikeBrand} ${bike.bikeModel}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: FledxColors.navy),
                        ),
                      ),
                      const SizedBox(width: 8),
                      StatusBadge(status: bike.assignmentStatus),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text('Plate: ${bike.registrationNumber} · ${bike.workLocation}', style: const TextStyle(color: FledxColors.textMuted)),
                  const SizedBox(height: 4),
                  Text('Current KM: ${bike.currentKm} KM', style: const TextStyle(fontWeight: FontWeight.w600, color: FledxColors.navy)),
                ],
              ),
            ),
          const SizedBox(height: 16),
          LayoutBuilder(
            builder: (context, constraints) {
              final cols = constraints.maxWidth < 310 ? 1 : (constraints.maxWidth >= 600 ? 4 : 2);
              return GridView.builder(
                itemCount: 4,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: cols,
                  mainAxisSpacing: 12,
                  crossAxisSpacing: 12,
                  mainAxisExtent: 108,
                ),
                itemBuilder: (context, index) {
                  final actions = [
                    _QuickActionCard(icon: Icons.folder_shared_outlined, label: loc.t('my_documents'), onTap: () => onOpenSection('documents')),
                    _QuickActionCard(icon: Icons.two_wheeler_outlined, label: loc.t('my_bike'), onTap: () => onOpenSection('bike')),
                    _QuickActionCard(icon: Icons.oil_barrel_outlined, label: loc.t('oil_change'), onTap: () => onOpenSection('oil')),
                    _QuickActionCard(icon: Icons.support_agent_outlined, label: loc.t('live_chat'), onTap: () => onOpenSection('chat')),
                  ];
                  return actions[index];
                },
              );
            },
          ),
        ],
      ),
    );
  }
}

class _QuickActionCard extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  const _QuickActionCard({required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: FledxColors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: FledxColors.border),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: FledxColors.teal, size: 28),
            const SizedBox(height: 8),
            Text(
              label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13, color: FledxColors.navy),
            ),
          ],
        ),
      ),
    );
  }
}

class MyProfileScreen extends StatefulWidget {
  const MyProfileScreen({super.key});

  @override
  State<MyProfileScreen> createState() => _MyProfileScreenState();
}

class _MyProfileScreenState extends State<MyProfileScreen> {
  final _nameCtrl = TextEditingController();
  final _mobileCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  bool _saving = false;
  bool _uploadingPhoto = false;

  @override
  void initState() {
    super.initState();
    final r = context.read<AppProvider>().currentRider;
    _nameCtrl.text = r?.fullName ?? '';
    _mobileCtrl.text = r?.mobile ?? '';
    _emailCtrl.text = r?.email ?? '';
  }

  Future<void> _uploadPhoto(ImageSource source) async {
    final picker = ImagePicker();
    final xfile = await picker.pickImage(source: source, imageQuality: 80, maxWidth: 1024);
    if (xfile == null || !mounted) return;
    setState(() => _uploadingPhoto = true);
    final bytes = await xfile.readAsBytes();
    final lower = xfile.name.toLowerCase();
    final mime = lower.endsWith('.png') ? 'image/png' : (lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
    final provider = context.read<AppProvider>();
    final res = await provider.api.call('uploadProfilePhoto', {
      'FileName': xfile.name,
      'MimeType': mime,
      'Base64Data': base64Encode(bytes),
    });
    if (res.success) await provider.refreshDashboard();
    if (!mounted) return;
    setState(() => _uploadingPhoto = false);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.message)));
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    final provider = context.read<AppProvider>();
    final res = await provider.api.call('updateRiderProfile', {
      'FullName': _nameCtrl.text.trim(),
      'Mobile': _mobileCtrl.text.trim(),
      'Email': _emailCtrl.text.trim(),
    });
    if (res.success) await provider.refreshDashboard();
    if (!mounted) return;
    setState(() => _saving = false);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.message)));
  }

  @override
  Widget build(BuildContext context) {
    final r = context.watch<AppProvider>().currentRider;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Wrap(
          spacing: 8,
          children: [
            OutlinedButton.icon(
              onPressed: _uploadingPhoto ? null : () => _uploadPhoto(ImageSource.camera),
              icon: const Icon(Icons.camera_alt_outlined, size: 18),
              label: Text(_uploadingPhoto ? 'Uploading...' : 'Click Photo'),
            ),
            OutlinedButton.icon(
              onPressed: _uploadingPhoto ? null : () => _uploadPhoto(ImageSource.gallery),
              icon: const Icon(Icons.photo_library_outlined, size: 18),
              label: const Text('Upload Photo'),
            ),
          ],
        ),
        const SizedBox(height: 8),
        ListTile(title: const Text('Rider ID (Read Only)'), subtitle: Text(r?.riderId ?? '')),
        ListTile(title: const Text('Account Status (Read Only)'), subtitle: StatusBadge(status: r?.status ?? '')),
        ListTile(title: const Text('Project / Location'), subtitle: Text('${r?.project ?? ''} · ${r?.workLocation ?? ''}')),
        const SizedBox(height: 12),
        TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'Full Name')),
        const SizedBox(height: 12),
        TextField(controller: _mobileCtrl, decoration: const InputDecoration(labelText: 'Mobile Number')),
        const SizedBox(height: 12),
        TextField(controller: _emailCtrl, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email (Optional)')),
        const SizedBox(height: 20),
        ElevatedButton(onPressed: _saving ? null : _save, child: const Text('Save Changes')),
      ],
    );
  }
}

class MyBikeScreen extends StatelessWidget {
  final VoidCallback onOpenMulkiya;
  const MyBikeScreen({super.key, required this.onOpenMulkiya});

  @override
  Widget build(BuildContext context) {
    final bike = context.watch<AppProvider>().assignedBike;
    if (bike == null) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: EmptyStateCard(icon: Icons.two_wheeler_outlined, message: 'No bike currently assigned. Please contact Admin.'),
      );
    }
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(color: FledxColors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: FledxColors.border)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('${bike.bikeBrand} ${bike.bikeModel}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: FledxColors.navy)),
              const SizedBox(height: 12),
              _infoRow('Registration No.', bike.registrationNumber),
              _infoRow('Bike Owner', bike.bikeOwner),
              _infoRow('Work Location', bike.workLocation),
              _infoRow('Current KM', '${bike.currentKm} KM'),
              _infoRow('Assigned Date', bike.assignedDate),
              _infoRow('Bike Status', bike.bikeStatus),
              const SizedBox(height: 16),
              ElevatedButton.icon(
                onPressed: onOpenMulkiya,
                icon: const Icon(Icons.badge_outlined),
                label: const Text('View Bike Mulkiya'),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _infoRow(String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Flexible(
              flex: 2,
              child: Text(label, style: const TextStyle(color: FledxColors.textMuted)),
            ),
            const SizedBox(width: 12),
            Flexible(
              flex: 3,
              child: Text(
                value,
                textAlign: TextAlign.end,
                style: const TextStyle(fontWeight: FontWeight.w600, color: FledxColors.navy),
              ),
            ),
          ],
        ),
      );
}

class MulkiyaViewerScreen extends StatefulWidget {
  const MulkiyaViewerScreen({super.key});

  @override
  State<MulkiyaViewerScreen> createState() => _MulkiyaViewerScreenState();
}

class _MulkiyaViewerScreenState extends State<MulkiyaViewerScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _data;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await context.read<AppProvider>().api.call('getBikeMulkiya');
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (res.success && res.data is Map<String, dynamic>) {
        _data = res.data;
      } else {
        _error = res.message;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Bike Mulkiya')),
      body: SafeArea(
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? Padding(padding: const EdgeInsets.all(16), child: EmptyStateCard(icon: Icons.lock_outline, message: _error!))
                : Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Plate: ${_data!['RegistrationNumber']}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
                        Text('Expiry Date: ${_data!['MulkiyaExpiry']}'),
                        const SizedBox(height: 16),
                        if ((_data!['MimeType'] ?? '').toString().startsWith('image/'))
                          Expanded(
                            child: Center(
                              child: InteractiveViewer(
                                child: Image.memory(base64Decode(_data!['Base64Data']), fit: BoxFit.contain),
                              ),
                            ),
                          )
                        else
                          Text('Document ready: ${_data!['FileName']}'),
                      ],
                    ),
                  ),
      ),
    );
  }
}
