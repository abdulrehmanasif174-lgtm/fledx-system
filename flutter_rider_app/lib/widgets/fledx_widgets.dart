import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../localization/app_localizations.dart';
import '../providers/app_provider.dart';
import '../utils/constants.dart';

class FledxAppBar extends StatelessWidget implements PreferredSizeWidget {
  final String title;
  final VoidCallback? onNotificationsTap;

  const FledxAppBar({super.key, required this.title, this.onNotificationsTap});

  @override
  Size get preferredSize => const Size.fromHeight(kToolbarHeight);

  @override
  Widget build(BuildContext context) {
    final unread = context.watch<AppProvider>().unreadNotifications;
    return AppBar(
      backgroundColor: FledxColors.navy,
      foregroundColor: FledxColors.white,
      title: Text(
        title,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 18),
      ),
      actions: [
        if (onNotificationsTap != null)
          Stack(
            children: [
              IconButton(
                icon: const Icon(Icons.notifications_outlined),
                onPressed: onNotificationsTap,
              ),
              if (unread > 0)
                Positioned(
                  right: 10,
                  top: 10,
                  child: Container(
                    padding: const EdgeInsets.all(4),
                    decoration: const BoxDecoration(color: FledxColors.teal, shape: BoxShape.circle),
                    child: Text('$unread', style: const TextStyle(fontSize: 10, color: FledxColors.navy, fontWeight: FontWeight.bold)),
                  ),
                ),
            ],
          ),
      ],
    );
  }
}

class FledxBottomNav extends StatelessWidget {
  final int currentIndex;
  final ValueChanged<int> onTap;

  const FledxBottomNav({super.key, required this.currentIndex, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations(context.watch<AppProvider>().langCode);
    return BottomNavigationBar(
      currentIndex: currentIndex,
      onTap: onTap,
      type: BottomNavigationBarType.fixed,
      backgroundColor: FledxColors.white,
      selectedItemColor: FledxColors.navy,
      unselectedItemColor: FledxColors.textMuted,
      selectedLabelStyle: const TextStyle(fontWeight: FontWeight.w600, fontSize: 11),
      unselectedLabelStyle: const TextStyle(fontSize: 11),
      items: [
        BottomNavigationBarItem(icon: const Icon(Icons.home_rounded), label: loc.t('home')),
        BottomNavigationBarItem(icon: const Icon(Icons.two_wheeler_rounded), label: loc.t('my_bike')),
        BottomNavigationBarItem(icon: const Icon(Icons.oil_barrel_rounded), label: loc.t('oil_change')),
        BottomNavigationBarItem(icon: const Icon(Icons.person_rounded), label: loc.t('my_profile')),
      ],
    );
  }
}

class FledxDrawer extends StatelessWidget {
  final ValueChanged<String> onNavigate;

  const FledxDrawer({super.key, required this.onNavigate});

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final loc = AppLocalizations(provider.langCode);
    final rider = provider.currentRider;

    final items = [
      {'id': 'profile', 'icon': Icons.person_outline, 'label': loc.t('my_profile')},
      {'id': 'bike', 'icon': Icons.two_wheeler_outlined, 'label': loc.t('my_bike')},
      {'id': 'documents', 'icon': Icons.folder_shared_outlined, 'label': loc.t('my_documents')},
      {'id': 'mulkiya', 'icon': Icons.badge_outlined, 'label': loc.t('mulkiya')},
      {'id': 'oil', 'icon': Icons.oil_barrel_outlined, 'label': loc.t('oil_change')},
      {'id': 'requests', 'icon': Icons.assignment_outlined, 'label': loc.t('my_requests')},
      {'id': 'notifications', 'icon': Icons.notifications_outlined, 'label': loc.t('notifications')},
      {'id': 'chat', 'icon': Icons.support_agent_outlined, 'label': loc.t('live_chat')},
      {'id': 'language', 'icon': Icons.language_outlined, 'label': loc.t('language')},
    ];

    return Drawer(
      backgroundColor: FledxColors.white,
      child: Column(
        children: [
          Container(
            width: double.infinity,
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 20),
            color: FledxColors.navy,
            child: SafeArea(
              bottom: false,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('FLEDX', style: TextStyle(color: FledxColors.teal, fontSize: 22, fontWeight: FontWeight.w800, letterSpacing: 1.5)),
                  const SizedBox(height: 8),
                  Text(
                    rider?.fullName ?? '',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: FledxColors.white, fontSize: 16, fontWeight: FontWeight.w600),
                  ),
                  Text(
                    rider?.riderId ?? '',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
                  ),
                ],
              ),
            ),
          ),
          Expanded(
            child: ListView(
              padding: EdgeInsets.zero,
              children: [
                ...items.map((item) => ListTile(
                      leading: Icon(item['icon'] as IconData, color: FledxColors.navy),
                      title: Text(
                        item['label'] as String,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w500),
                      ),
                      onTap: () {
                        Navigator.pop(context);
                        onNavigate(item['id'] as String);
                      },
                    )),
                const Divider(),
                ListTile(
                  leading: const Icon(Icons.logout, color: FledxColors.error),
                  title: Text(loc.t('logout'), style: const TextStyle(color: FledxColors.error, fontWeight: FontWeight.w600)),
                  onTap: () async {
                    Navigator.pop(context);
                    await provider.logout();
                    onNavigate('logout');
                  },
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class StatusBadge extends StatelessWidget {
  final String status;
  const StatusBadge({super.key, required this.status});

  @override
  Widget build(BuildContext context) {
    final s = status.toUpperCase();
    Color color = FledxColors.textMuted;
    if (s == 'APPROVED' || s == 'ACTIVE' || s == 'COMPLETED') color = FledxColors.success;
    if (s == 'PENDING') color = FledxColors.warning;
    if (s == 'REJECTED' || s == 'SUSPENDED' || s == 'EXPIRED') color = FledxColors.error;

    return Text(
      s,
      style: TextStyle(color: color, fontWeight: FontWeight.w700, fontSize: 12, letterSpacing: 0.5),
    );
  }
}

class EmptyStateCard extends StatelessWidget {
  final IconData icon;
  final String message;

  const EmptyStateCard({super.key, required this.icon, required this.message});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: FledxColors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: FledxColors.border),
      ),
      child: Column(
        children: [
          Icon(icon, size: 40, color: FledxColors.textMuted),
          const SizedBox(height: 12),
          Text(message, textAlign: TextAlign.center, style: const TextStyle(color: FledxColors.textMuted, fontSize: 14)),
        ],
      ),
    );
  }
}

Future<bool> showConfirmationDialog(BuildContext context, String title, String content) async {
  final res = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Text(content),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
        ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Confirm')),
      ],
    ),
  );
  return res == true;
}
