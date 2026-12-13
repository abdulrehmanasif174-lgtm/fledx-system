import 'dart:convert';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import '../models/fledx_models.dart';
import '../providers/app_provider.dart';
import '../utils/constants.dart';
import '../widgets/fledx_widgets.dart';

class MyDocumentsScreen extends StatefulWidget {
  const MyDocumentsScreen({super.key});

  @override
  State<MyDocumentsScreen> createState() => _MyDocumentsScreenState();
}

class _MyDocumentsScreenState extends State<MyDocumentsScreen> {
  List<dynamic> _docs = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await context.read<AppProvider>().api.call('getMyDocuments');
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (res.success && res.data is List) _docs = res.data;
    });
  }

  Future<void> _openUpload(String docType) async {
    final uploaded = await Navigator.push<bool>(
      context,
      MaterialPageRoute(builder: (_) => DocumentUploadScreen(documentType: docType)),
    );
    if (uploaded == true) _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Documents')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                _docCard('EMIRATES_ID', 'Emirates ID'),
                const SizedBox(height: 12),
                _docCard('DRIVING_LICENCE', 'Driving Licence'),
              ],
            ),
    );
  }

  Widget _docCard(String docType, String title) {
    final match = _docs.cast<Map<String, dynamic>?>().firstWhere((d) => d?['DocumentType'] == docType, orElse: () => null);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: FledxColors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: FledxColors.border)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: FledxColors.navy),
                ),
              ),
              const SizedBox(width: 8),
              StatusBadge(status: match?['ReviewStatus'] ?? 'NOT UPLOADED'),
            ],
          ),
          const SizedBox(height: 8),
          if (match != null) ...[
            Text('Upload Date: ${match['UploadDate']}', style: const TextStyle(color: FledxColors.textMuted, fontSize: 13)),
            Text('Expiry Date: ${match['ExpiryDate']}', style: const TextStyle(color: FledxColors.textMuted, fontSize: 13)),
          ] else
            const Text('No document uploaded yet.', style: TextStyle(color: FledxColors.textMuted)),
          const SizedBox(height: 12),
          ElevatedButton(
            onPressed: () => _openUpload(docType),
            child: Text(match != null ? 'Replace Document' : 'Upload Document'),
          ),
        ],
      ),
    );
  }
}

class DocumentUploadScreen extends StatefulWidget {
  final String documentType;
  const DocumentUploadScreen({super.key, required this.documentType});

  @override
  State<DocumentUploadScreen> createState() => _DocumentUploadScreenState();
}

class _DocumentUploadScreenState extends State<DocumentUploadScreen> {
  final _expiryCtrl = TextEditingController();
  File? _selectedFile;
  String? _fileName;
  String _mimeType = 'image/jpeg';
  bool _uploading = false;

  Future<void> _pickImage(ImageSource src) async {
    final picked = await ImagePicker().pickImage(source: src, imageQuality: 85);
    if (picked == null) return;
    setState(() {
      _selectedFile = File(picked.path);
      _fileName = picked.name;
      _mimeType = 'image/jpeg';
    });
  }

  Future<void> _pickFile() async {
    final res = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['jpg', 'jpeg', 'png', 'pdf']);
    if (res == null || res.files.single.path == null) return;
    final f = res.files.single;
    setState(() {
      _selectedFile = File(f.path!);
      _fileName = f.name;
      _mimeType = f.extension == 'pdf' ? 'application/pdf' : 'image/jpeg';
    });
  }

  Future<void> _upload() async {
    if (_selectedFile == null) return;
    setState(() => _uploading = true);
    final bytes = await _selectedFile!.readAsBytes();
    final res = await context.read<AppProvider>().api.call('uploadDocument', {
      'DocumentType': widget.documentType,
      'FileName': _fileName ?? 'document.jpg',
      'MimeType': _mimeType,
      'Base64Data': base64Encode(bytes),
      'ExpiryDate': _expiryCtrl.text.trim(),
    });
    if (!mounted) return;
    setState(() => _uploading = false);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.message)));
    if (res.success) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Upload ${widget.documentType}')),
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            padding: const EdgeInsets.all(16),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: (constraints.maxHeight - 32).clamp(0.0, double.infinity)),
              child: IntrinsicHeight(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        OutlinedButton.icon(onPressed: () => _pickImage(ImageSource.camera), icon: const Icon(Icons.camera_alt, size: 18), label: const Text('Camera')),
                        OutlinedButton.icon(onPressed: () => _pickImage(ImageSource.gallery), icon: const Icon(Icons.photo, size: 18), label: const Text('Gallery')),
                        OutlinedButton.icon(onPressed: _pickFile, icon: const Icon(Icons.attach_file, size: 18), label: const Text('File')),
                      ],
                    ),
                    const SizedBox(height: 16),
                    TextField(controller: _expiryCtrl, decoration: const InputDecoration(labelText: 'Expiry Date (YYYY-MM-DD)')),
                    const SizedBox(height: 16),
                    if (_selectedFile != null && _mimeType.startsWith('image/'))
                      ConstrainedBox(
                        constraints: const BoxConstraints(maxHeight: 280),
                        child: Image.file(_selectedFile!, fit: BoxFit.contain),
                      )
                    else if (_fileName != null)
                      Text('Selected file: $_fileName'),
                    const Spacer(),
                    const SizedBox(height: 16),
                    ElevatedButton(onPressed: (_selectedFile == null || _uploading) ? null : _upload, child: const Text('Confirm & Upload')),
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

class OilChangeScreen extends StatefulWidget {
  const OilChangeScreen({super.key});

  @override
  State<OilChangeScreen> createState() => _OilChangeScreenState();
}

class _OilChangeScreenState extends State<OilChangeScreen> {
  final _kmCtrl = TextEditingController();
  OilStatusRules? _rules;
  AssignedBikeModel? _bike;
  RiderModel? _rider;
  bool _loading = true;
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await context.read<AppProvider>().api.call('getOilChangeStatus');
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (res.success && res.data is Map && res.data['hasBike'] == true) {
        _bike = AssignedBikeModel.fromJson(res.data['bike']);
        _rules = OilStatusRules.fromJson(res.data['rules']);
        if (res.data['rider'] is Map<String, dynamic>) {
          _rider = RiderModel.fromJson(res.data['rider']);
        }
      }
    });
  }

  Future<void> _submit() async {
    final km = int.tryParse(_kmCtrl.text.trim());
    if (km == null) return;
    setState(() => _submitting = true);
    final res = await context.read<AppProvider>().api.call('submitOilChangeRequest', {'SubmittedKM': km});
    if (!mounted) return;
    setState(() => _submitting = false);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.message)));
    if (res.success) {
      _kmCtrl.clear();
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_bike == null || _rules == null) {
      return const Padding(padding: EdgeInsets.all(16), child: EmptyStateCard(icon: Icons.oil_barrel_outlined, message: 'No bike assigned. Oil change unavailable.'));
    }

    final rider = _rider ?? context.read<AppProvider>().rider;
    final enteredKm = int.tryParse(_kmCtrl.text.trim());
    final diffKm = enteredKm != null ? enteredKm - _rules!.lastApprovedKm : null;
    final nextKm = enteredKm != null ? enteredKm + _rules!.serviceInterval : null;
    String liveStatus = '';
    if (diffKm != null) {
      if (diffKm < 1400) {
        liveStatus = 'BLOCKED (< 1,400 KM)';
      } else if (diffKm >= 1600) {
        liveStatus = 'PENALTY 30 AED (+1,600 KM)';
      } else if (diffKm >= 1550) {
        liveStatus = 'WARNING (+1,550 KM)';
      } else {
        liveStatus = 'NORMAL (+1,500 KM)';
      }
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (rider != null)
          Container(
            padding: const EdgeInsets.all(16),
            margin: const EdgeInsets.only(bottom: 12),
            decoration: BoxDecoration(color: FledxColors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: FledxColors.border)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(rider.fullName, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: FledxColors.navy)),
                const SizedBox(height: 4),
                Text('${rider.riderId} · ${rider.mobile} · ${rider.project}', style: const TextStyle(fontSize: 12, color: FledxColors.textMuted)),
              ],
            ),
          ),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: FledxColors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: FledxColors.border)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('${_bike!.bikeBrand} · ${_bike!.registrationNumber}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold, color: FledxColors.navy)),
              const SizedBox(height: 8),
              Text('Old KM (Last Date ${_rules!.lastApprovedDate}): ${_rules!.lastApprovedKm} KM'),
              Text('Blocked Below (+1,400 KM): ${_rules!.eligibleAtKm} KM'),
              Text('Normal Due (+1,500 KM): ${_rules!.nextDueKm} KM'),
              Text('Warning (+1,550 KM): ${_rules!.warningAtKm} KM'),
              Text('Penalty ${_rules!.penaltyAmount} ${_rules!.currency} (+1,600 KM): ${_rules!.penaltyAtKm} KM'),
            ],
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _kmCtrl,
          keyboardType: TextInputType.number,
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(labelText: 'Enter Current Odometer KM'),
        ),
        if (enteredKm != null && diffKm != null && nextKm != null) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: const Color(0xFFECFEFF), borderRadius: BorderRadius.circular(12), border: Border.all(color: FledxColors.teal)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Driven KM: $diffKm KM · Status: $liveStatus', style: const TextStyle(fontWeight: FontWeight.bold, color: FledxColors.navy)),
                const SizedBox(height: 4),
                Text('Next Oil Change KM (Current + 1,500): $nextKm KM', style: const TextStyle(fontWeight: FontWeight.w600, color: FledxColors.navy)),
              ],
            ),
          ),
        ],
        const SizedBox(height: 16),
        ElevatedButton(
          onPressed: (_rules!.hasPendingRequest || _submitting || (diffKm != null && diffKm < 1400)) ? null : _submit,
          child: Text(_rules!.hasPendingRequest ? 'Pending Approval with Admin' : 'Send for Admin Approval'),
        ),
        const SizedBox(height: 12),
        OutlinedButton(
          onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const OilChangeHistoryScreen())),
          child: const Text('View Oil Change History & Invoices'),
        ),
      ],
    );
  }
}

class OilChangeHistoryScreen extends StatefulWidget {
  const OilChangeHistoryScreen({super.key});

  @override
  State<OilChangeHistoryScreen> createState() => _OilChangeHistoryScreenState();
}

class _OilChangeHistoryScreenState extends State<OilChangeHistoryScreen> {
  List<dynamic> _rows = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await context.read<AppProvider>().api.call('getMyOilChangeRequests');
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (res.success && res.data is List) _rows = res.data;
    });
  }

  void _showInvoiceSheet(Map<String, dynamic> r) {
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        title: Text('Invoice ${r['InvoiceNumber'] ?? r['RequestID']}'),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
            children: [
              Text('Status: ${r['OilStatus'] ?? 'NORMAL'}', style: const TextStyle(fontWeight: FontWeight.bold)),
              Text('Penalty: ${r['PenaltyAmount'] ?? 0} AED'),
              const Divider(),
              Text('Rider: ${r['RiderFullName'] ?? r['RiderName'] ?? r['RiderID']} (${r['RiderID']})'),
              Text('Mobile: ${r['RiderMobile'] ?? '-'} · ${r['RiderProject'] ?? '-'}'),
              const Divider(),
              Text('Bike: ${r['BikeBrand'] ?? ''} ${r['BikeModel'] ?? ''} · ${r['RegistrationNumber']}'),
              const Divider(),
              Text('Old KM (${r['PreviousServiceDate'] ?? '-'}): ${r['PreviousServiceKM']} KM'),
              Text('Current KM: ${r['SubmittedKM']} KM'),
              Text('Driven KM: ${r['DrivenKM']} KM'),
              Text('Next Oil Change KM (+1,500): ${r['NextServiceKM']} KM', style: const TextStyle(fontWeight: FontWeight.bold)),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Close')),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Oil Change History')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _rows.isEmpty
              ? const Padding(padding: EdgeInsets.all(16), child: EmptyStateCard(icon: Icons.history, message: 'No oil change requests found.'))
              : ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: _rows.length,
                  itemBuilder: (_, i) {
                    final r = _rows[i];
                    return Card(
                      child: ListTile(
                        onTap: () => _showInvoiceSheet(r),
                        title: Text('${r['RegistrationNumber']} · ${r['SubmittedKM']} KM (${r['OilStatus'] ?? 'NORMAL'})'),
                        subtitle: Text('Old: ${r['PreviousServiceKM']} KM · Next: ${r['NextServiceKM'] ?? ''} KM · Penalty: ${r['PenaltyAmount']} AED\nInvoice: ${r['InvoiceNumber'] ?? '-'}'),
                        trailing: StatusBadge(status: r['RequestStatus'] ?? ''),
                      ),
                    );
                  },
                ),
    );
  }
}
