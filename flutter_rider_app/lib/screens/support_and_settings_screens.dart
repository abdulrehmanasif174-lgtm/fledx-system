import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import '../localization/app_localizations.dart';
import '../providers/app_provider.dart';
import '../utils/constants.dart';
import '../widgets/fledx_widgets.dart';

class MyRequestsScreen extends StatefulWidget {
  const MyRequestsScreen({super.key});

  @override
  State<MyRequestsScreen> createState() => _MyRequestsScreenState();
}

class _MyRequestsScreenState extends State<MyRequestsScreen> {
  final _descCtrl = TextEditingController();
  String _reqType = 'Bike Maintenance';
  List<dynamic> _requests = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await context.read<AppProvider>().api.call('getMyRequests');
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (res.success && res.data is List) _requests = res.data;
    });
  }

  Future<void> _submit() async {
    if (_descCtrl.text.trim().isEmpty) return;
    final res = await context.read<AppProvider>().api.call('submitRequest', {
      'RequestType': _reqType,
      'Description': _descCtrl.text.trim(),
    });
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(res.message)));
    if (res.success) {
      _descCtrl.clear();
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Requests')),
      body: SafeArea(
        child: ListView(
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          padding: const EdgeInsets.all(16),
          children: [
            DropdownButtonFormField<String>(
              value: _reqType,
              isExpanded: true,
              items: ['Bike Maintenance', 'Leave Request', 'Document Issue', 'Other']
                  .map((e) => DropdownMenuItem(value: e, child: Text(e, overflow: TextOverflow.ellipsis)))
                  .toList(),
              onChanged: (v) => setState(() => _reqType = v ?? _reqType),
              decoration: const InputDecoration(labelText: 'Request Type'),
            ),
          const SizedBox(height: 12),
          TextField(controller: _descCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Description')),
          const SizedBox(height: 12),
          ElevatedButton(onPressed: _submit, child: const Text('Submit Request')),
          const SizedBox(height: 20),
          if (_loading)
            const Center(child: CircularProgressIndicator())
          else
            ..._requests.map((r) => Card(
                  child: ListTile(
                    title: Text('${r['RequestType']} (${r['RequestID']})'),
                    subtitle: Text('${r['Description']}\nRemarks: ${r['AdminRemarks'] ?? '-'}'),
                    trailing: StatusBadge(status: r['Status'] ?? ''),
                  ),
                )),
          ],
        ),
      ),
    );
  }
}

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  List<dynamic> _items = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await context.read<AppProvider>().api.call('getMyNotifications');
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (res.success && res.data is List) _items = res.data;
    });
  }

  Future<void> _markRead(String id) async {
    await context.read<AppProvider>().api.call('markNotificationRead', {'NotificationID': id});
    await context.read<AppProvider>().refreshDashboard();
    _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Notifications')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _items.isEmpty
              ? const Padding(padding: EdgeInsets.all(16), child: EmptyStateCard(icon: Icons.notifications_none, message: 'No notifications yet.'))
              : ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: _items.length,
                  itemBuilder: (_, i) {
                    final n = _items[i];
                    final isRead = n['IsRead'].toString().toUpperCase() == 'TRUE';
                    return Card(
                      color: isRead ? FledxColors.white : const Color(0xFFECFEFF),
                      child: ListTile(
                        title: Text(n['Title'] ?? '', style: TextStyle(fontWeight: isRead ? FontWeight.w500 : FontWeight.bold)),
                        subtitle: Text('${n['Message']}\n${n['CreatedAt']}'),
                        trailing: isRead ? null : TextButton(onPressed: () => _markRead(n['NotificationID']), child: const Text('Mark Read')),
                      ),
                    );
                  },
                ),
    );
  }
}

class LiveChatScreen extends StatefulWidget {
  const LiveChatScreen({super.key});

  @override
  State<LiveChatScreen> createState() => _LiveChatScreenState();
}

class _LiveChatScreenState extends State<LiveChatScreen> {
  final _msgCtrl = TextEditingController();
  List<dynamic> _messages = [];
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final res = await context.read<AppProvider>().api.call('getMyConversation');
    if (!mounted) return;
    if (res.success && res.data is List) {
      setState(() => _messages = res.data);
    }
  }

  Future<void> _send({File? imageFile}) async {
    final text = _msgCtrl.text.trim();
    if (text.isEmpty && imageFile == null) return;
    setState(() => _sending = true);

    final payload = <String, dynamic>{'MessageText': text};
    if (imageFile != null) {
      payload['Base64Data'] = base64Encode(await imageFile.readAsBytes());
      payload['MimeType'] = 'image/jpeg';
      payload['FileName'] = 'chat_photo.jpg';
    }
    final res = await context.read<AppProvider>().api.call('sendChatMessage', payload);
    if (!mounted) return;
    setState(() => _sending = false);
    if (res.success) {
      _msgCtrl.clear();
      _load();
    }
  }

  Future<void> _attach(ImageSource src) async {
    final img = await ImagePicker().pickImage(source: src, imageQuality: 75);
    if (img != null) _send(imageFile: File(img.path));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Live Chat / Support')),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: ListView.builder(
                keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                padding: const EdgeInsets.all(16),
                itemCount: _messages.length,
                itemBuilder: (_, i) {
                  final m = _messages[i];
                  final isRider = m['SenderType'] == 'RIDER';
                  return Align(
                    alignment: isRider ? Alignment.centerRight : Alignment.centerLeft,
                    child: Container(
                      constraints: BoxConstraints(
                        maxWidth: MediaQuery.of(context).size.width * 0.78,
                      ),
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: isRider ? FledxColors.navy : FledxColors.white,
                        borderRadius: BorderRadius.circular(14),
                        border: isRider ? null : Border.all(color: FledxColors.border),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if ((m['MessageText'] ?? '').toString().isNotEmpty)
                            Text(m['MessageText'], style: TextStyle(color: isRider ? FledxColors.white : FledxColors.navy)),
                          const SizedBox(height: 4),
                          Text(m['SentAt'] ?? '', style: const TextStyle(fontSize: 10, color: FledxColors.textMuted)),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
              color: FledxColors.white,
              child: Row(
                children: [
                  IconButton(
                    icon: const Icon(Icons.camera_alt_outlined),
                    visualDensity: VisualDensity.compact,
                    onPressed: () => _attach(ImageSource.camera),
                  ),
                  IconButton(
                    icon: const Icon(Icons.photo_outlined),
                    visualDensity: VisualDensity.compact,
                    onPressed: () => _attach(ImageSource.gallery),
                  ),
                  Expanded(child: TextField(controller: _msgCtrl, decoration: const InputDecoration(hintText: 'Type a message...'))),
                  IconButton(icon: const Icon(Icons.send_rounded, color: FledxColors.teal), onPressed: _sending ? null : () => _send()),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final loc = AppLocalizations(provider.langCode);
    return Scaffold(
      appBar: AppBar(title: Text(loc.t('settings'))),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(loc.t('language'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: FledxColors.navy)),
                    const SizedBox(height: 4),
                    Text(
                      provider.langCode == 'ar' ? 'العربية (RTL)' : 'English (LTR)',
                      style: const TextStyle(fontSize: 13, color: FledxColors.textMuted),
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      child: SegmentedButton<String>(
                        segments: const [
                          ButtonSegment(value: 'en', label: Text('EN')),
                          ButtonSegment(value: 'ar', label: Text('AR')),
                        ],
                        selected: {provider.langCode},
                        onSelectionChanged: (s) => provider.setLanguage(s.first),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
