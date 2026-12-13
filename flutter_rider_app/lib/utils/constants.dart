import 'package:flutter/material.dart';

class FledxColors {
  static const Color navy = Color(0xFF102139);
  static const Color teal = Color(0xFF16C5AC);
  static const Color white = Color(0xFFFFFFFF);
  static const Color background = Color(0xFFF5F7FA);
  static const Color textPrimary = Color(0xFF102139);
  static const Color textMuted = Color(0xFF64748B);
  static const Color border = Color(0xFFE2E8F0);
  static const Color success = Color(0xFF16A34A);
  static const Color warning = Color(0xFFD97706);
  static const Color error = Color(0xFFDC2626);
}

class FledxConfig {
  // Override at build time with --dart-define=FLEDX_API_URL=https://script.google.com/macros/s/.../exec
  static const String apiUrl = String.fromEnvironment(
    'FLEDX_API_URL',
    defaultValue: 'https://ais-pre-ymgwtsbpjnsbjoccz72gxk-1008582889432.europe-west2.run.app/api/fledx',
  );
  static const int maxUploadBytes = 5 * 1024 * 1024;
  static const Duration pollInterval = Duration(seconds: 12);
}
