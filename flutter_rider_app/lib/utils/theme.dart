import 'package:flutter/material.dart';
import 'constants.dart';

class FledxTheme {
  static ThemeData light() {
    return ThemeData(
      useMaterial3: true,
      scaffoldBackgroundColor: FledxColors.background,
      colorScheme: const ColorScheme.light(
        primary: FledxColors.navy,
        secondary: FledxColors.teal,
        surface: FledxColors.white,
        error: FledxColors.error,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: FledxColors.navy,
        foregroundColor: FledxColors.white,
        elevation: 0,
        centerTitle: false,
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: FledxColors.navy,
          foregroundColor: FledxColors.white,
          minimumSize: const Size.fromHeight(48),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          textStyle: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: FledxColors.white,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: FledxColors.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: FledxColors.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: FledxColors.teal, width: 1.6),
        ),
      ),
    );
  }
}
