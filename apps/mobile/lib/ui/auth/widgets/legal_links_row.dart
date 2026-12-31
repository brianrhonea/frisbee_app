import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../config/legal_links.dart';
import '../../core/themes/theme.dart';

/// Opens a legal page in the browser; says so if it can't.
Future<void> openLegalUrl(BuildContext context, Uri url) async {
  if (!await launchUrl(url, mode: LaunchMode.externalApplication) &&
      context.mounted) {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text("Couldn't open $url")));
  }
}

/// Small "Terms" and "Privacy Policy" links for the foot of a sign-in screen.
class LegalLinksRow extends StatelessWidget {
  const LegalLinksRow({super.key});

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    Widget link(String label, Uri url) => TextButton(
      style: TextButton.styleFrom(
        foregroundColor: c.muted,
        textStyle: AppText.secondary,
      ),
      onPressed: () => openLegalUrl(context, url),
      child: Text(label),
    );
    return Wrap(
      alignment: WrapAlignment.center,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        link('Terms', LegalLinks.terms),
        link('Privacy Policy', LegalLinks.privacy),
      ],
    );
  }
}
