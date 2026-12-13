import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';
import 'localization/app_localizations.dart';
import 'providers/app_provider.dart';
import 'screens/auth_screens.dart';
import 'screens/docs_and_oil_screens.dart';
import 'screens/home_and_bike_screens.dart';
import 'screens/support_and_settings_screens.dart';
import 'utils/theme.dart';
import 'widgets/fledx_widgets.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    ChangeNotifierProvider(
      create: (_) => AppProvider()..loadSavedLanguage(),
      child: const FledxRiderApp(),
    ),
  );
}

class FledxRiderApp extends StatelessWidget {
  const FledxRiderApp({super.key});

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    return MaterialApp(
      title: 'FLEDX Rider',
      debugShowCheckedModeBanner: false,
      theme: FledxTheme.light(),
      locale: provider.locale,
      supportedLocales: const [Locale('en'), Locale('ar')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      builder: (context, child) {
        return Directionality(
          textDirection: provider.isRtl ? TextDirection.rtl : TextDirection.ltr,
          child: child ?? const SizedBox.shrink(),
        );
      },
      home: const RootNavigator(),
    );
  }
}

class RootNavigator extends StatefulWidget {
  const RootNavigator({super.key});

  @override
  State<RootNavigator> createState() => _RootNavigatorState();
}

class _RootNavigatorState extends State<RootNavigator> {
  String _authRoute = 'splash';
  int _tabIndex = 0;

  void _openSection(String id) {
    switch (id) {
      case 'home': setState(() => _tabIndex = 0); break;
      case 'bike': setState(() => _tabIndex = 1); break;
      case 'oil': setState(() => _tabIndex = 2); break;
      case 'profile': setState(() => _tabIndex = 3); break;
      case 'documents': Navigator.push(context, MaterialPageRoute(builder: (_) => const MyDocumentsScreen())); break;
      case 'mulkiya': Navigator.push(context, MaterialPageRoute(builder: (_) => const MulkiyaViewerScreen())); break;
      case 'requests': Navigator.push(context, MaterialPageRoute(builder: (_) => const MyRequestsScreen())); break;
      case 'notifications': Navigator.push(context, MaterialPageRoute(builder: (_) => const NotificationsScreen())); break;
      case 'chat': Navigator.push(context, MaterialPageRoute(builder: (_) => const LiveChatScreen())); break;
      case 'language': Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen())); break;
      case 'logout': setState(() => _authRoute = 'login'); break;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_authRoute == 'splash') {
      return SplashScreen(
        onAuthenticated: () => setState(() => _authRoute = 'main'),
        onUnauthenticated: () => setState(() => _authRoute = 'login'),
      );
    }
    if (_authRoute == 'login') {
      return LoginScreen(
        onSuccess: () => setState(() => _authRoute = 'main'),
        onPending: () => setState(() => _authRoute = 'pending'),
        onGoRegister: () => setState(() => _authRoute = 'register'),
      );
    }
    if (_authRoute == 'register') {
      return RegistrationScreen(onBackLogin: () => setState(() => _authRoute = 'login'));
    }
    if (_authRoute == 'pending') {
      return PendingApprovalScreen(onBackLogin: () => setState(() => _authRoute = 'login'));
    }

    final loc = AppLocalizations(context.watch<AppProvider>().langCode);
    final titles = [loc.t('home'), loc.t('my_bike'), loc.t('oil_change'), loc.t('my_profile')];
    final pages = [
      HomeDashboardScreen(onOpenSection: _openSection),
      MyBikeScreen(onOpenMulkiya: () => _openSection('mulkiya')),
      const OilChangeScreen(),
      const MyProfileScreen(),
    ];

    return Scaffold(
      appBar: FledxAppBar(title: titles[_tabIndex], onNotificationsTap: () => _openSection('notifications')),
      drawer: FledxDrawer(onNavigate: _openSection),
      body: pages[_tabIndex],
      bottomNavigationBar: FledxBottomNav(currentIndex: _tabIndex, onTap: (i) => setState(() => _tabIndex = i)),
    );
  }
}
