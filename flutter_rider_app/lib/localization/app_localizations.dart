class AppLocalizations {
  final String langCode;
  AppLocalizations(this.langCode);

  bool get isArabic => langCode == 'ar';

  static const Map<String, Map<String, String>> _strings = {
    'en': {
      'app_title': 'FLEDX Rider',
      'welcome': 'Welcome',
      'home': 'Home',
      'my_bike': 'My Bike',
      'oil_change': 'Oil Change',
      'my_profile': 'My Profile',
      'my_documents': 'My Documents',
      'mulkiya': 'Mulkiya',
      'my_requests': 'My Requests',
      'notifications': 'Notifications',
      'live_chat': 'Live Chat / Support',
      'language': 'Language',
      'logout': 'Logout',
      'settings': 'Settings',
      'rider_id': 'Rider ID',
      'pin': 'PIN',
      'login': 'Login',
      'register': 'Register as New Rider',
      'forgot_pin': 'Forgot PIN / Contact Admin',
      'no_bike': 'No bike currently assigned. Please contact Admin.',
      'submit': 'Submit',
      'save_changes': 'Save Changes',
      'approved': 'APPROVED',
      'pending': 'PENDING',
    },
    'ar': {
      'app_title': 'فليدكس للسائقين',
      'welcome': 'مرحباً',
      'home': 'الرئيسية',
      'my_bike': 'دراجتي',
      'oil_change': 'تغيير الزيت',
      'my_profile': 'ملفي الشخصي',
      'my_documents': 'مستنداتي',
      'mulkiya': 'الملكية',
      'my_requests': 'طلباتي',
      'notifications': 'الإشعارات',
      'live_chat': 'الدعم المباشر',
      'language': 'اللغة',
      'logout': 'تسجيل الخروج',
      'settings': 'الإعدادات',
      'rider_id': 'رقم السائق',
      'pin': 'الرمز السري',
      'login': 'تسجيل الدخول',
      'register': 'تسجيل سائق جديد',
      'forgot_pin': 'نسيت الرمز؟ تواصل مع الإدارة',
      'no_bike': 'لا توجد دراجة مخصصة حالياً. يرجى التواصل مع الإدارة.',
      'submit': 'إرسال',
      'save_changes': 'حفظ التغييرات',
      'approved': 'معتمد',
      'pending': 'قيد المراجعة',
    },
  };

  String t(String key) => _strings[langCode]?[key] ?? _strings['en']![key] ?? key;
}
