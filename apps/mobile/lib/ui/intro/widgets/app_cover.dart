import 'package:flutter/widgets.dart';

/// Says to what is underneath that something covers the whole app (the
/// cold-start intro, the "Update required" screen), so it shouldn't put a
/// system prompt over it.
class AppCover extends StatelessWidget {
  const AppCover({super.key, required this.covering, required this.child});

  final bool covering;
  final Widget child;

  /// Whether anything above covers the app; false where nothing says so.
  static bool of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<_Covered>()?.covered ?? false;

  @override
  Widget build(BuildContext context) =>
      _Covered(covered: covering || of(context), child: child);
}

class _Covered extends InheritedWidget {
  const _Covered({required this.covered, required super.child});

  final bool covered;

  @override
  bool updateShouldNotify(_Covered old) => covered != old.covered;
}
