import 'package:flutter/cupertino.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../core/themes/theme.dart';

/// Width at which chats show their list beside the open conversation.
const chatSplitBreakpoint = 840.0;

/// Width of the chat list beside an open conversation.
const chatListWidth = 340.0;

bool isChatSplit(BoxConstraints c) => c.maxWidth >= chatSplitBreakpoint;

/// The chat list on the left, the open conversation (or [placeholder]) on
/// the right. For wide layouts only.
class ChatSplit extends StatelessWidget {
  const ChatSplit({
    super.key,
    required this.list,
    required this.detail,
    this.placeholder = const ChatPlaceholder(),
  });

  final Widget list;
  final Widget? detail;
  final Widget placeholder;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          width: chatListWidth,
          child: Material(color: c.background, child: list),
        ),
        VerticalDivider(width: 1, color: c.border),
        Expanded(child: detail ?? placeholder),
      ],
    );
  }
}

class ChatPlaceholder extends StatelessWidget {
  const ChatPlaceholder({super.key, this.text = 'Pick a chat to open it.'});

  final String text;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.forum_outlined, size: 56, color: c.muted),
          const SizedBox(height: 12),
          Text(text, style: TextStyle(color: c.muted)),
        ],
      ),
    );
  }
}

/// Opens the chat panel (the Scaffold's drawer) on phones.
class ChatListButton extends StatelessWidget {
  const ChatListButton({super.key});

  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: 'Chats',
    icon: const Icon(Icons.forum_outlined),
    onPressed: () => Scaffold.of(context).openDrawer(),
  );
}

/// The chat panel on phones: [list] under a header that leaves chat.
class ChatDrawer extends StatelessWidget {
  const ChatDrawer({
    super.key,
    required this.title,
    required this.list,
    this.onExit,
  });

  final String title;
  final Widget list;

  /// Leaves chat (e.g. back to the team). Defaults to popping the page.
  final VoidCallback? onExit;

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Drawer(
      width: chatListWidth,
      backgroundColor: c.background,
      child: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ListTile(
              leading: const BackButtonIcon(),
              title: Text(
                title,
                style: TextStyle(fontWeight: FontWeight.w700, color: c.ink),
              ),
              onTap: () {
                Navigator.pop(context); // close the drawer
                (onExit ?? () => context.pop())();
              },
            ),
            Divider(height: 1, color: c.border),
            Expanded(child: list),
          ],
        ),
      ),
    );
  }
}

/// Slides a chat in from the right, the way a phone opens a conversation
/// (Discord-style): the page under it shifts a little left as it arrives
/// ([chatPageParallax]) and back reverses it. iOS and macOS get the native
/// page, so swiping from the left edge drags it back with the finger and
/// can be cancelled; Android's back swipe drags it the same way, following
/// the finger and cancelling if let go early ([BackGestureFollower]).
///
/// [instant] shows the page without sliding in (on iOS the native page
/// always slides), for one a chat page covers at the same moment.
Page<void> chatPage(
  BuildContext context,
  LocalKey key,
  Widget child, {
  bool instant = false,
}) => switch (defaultTargetPlatform) {
  TargetPlatform.iOS ||
  TargetPlatform.macOS => CupertinoPage(key: key, child: child),
  _ => _slidePage(context, key, child, instant: instant),
};

/// How far a chat page pushes the page under it left, as a share of its
/// width (the native iOS page uses a third).
const chatPageParallax = 0.3;

CustomTransitionPage<void> _slidePage(
  BuildContext context,
  LocalKey key,
  Widget child, {
  bool instant = false,
}) => CustomTransitionPage(
  key: key,
  child: child,
  transitionDuration: instant
      ? Duration.zero
      : AppMotion.of(context, AppMotion.pageIn),
  reverseTransitionDuration: AppMotion.of(context, AppMotion.pageOut),
  transitionsBuilder: (context, animation, secondaryAnimation, child) {
    // Reduce motion: the page just appears.
    if (MediaQuery.disableAnimationsOf(context)) return child;
    final enter = CurvedAnimation(
      parent: animation,
      curve: AppMotion.easing,
      reverseCurve: AppMotion.easing,
    );
    final under = CurvedAnimation(
      parent: secondaryAnimation,
      curve: AppMotion.easing,
      reverseCurve: AppMotion.easing,
    );
    final route = ModalRoute.of(context);
    final slide = SlideTransition(
      // This page, shifting left as another chat page covers it.
      position: Tween(
        begin: Offset.zero,
        end: const Offset(-chatPageParallax, 0),
      ).animate(under),
      child: SlideTransition(
        position: Tween(
          begin: const Offset(1, 0),
          end: Offset.zero,
        ).animate(enter),
        // A shadow along the leading edge, so the page reads as on top
        // while it moves.
        child: DecoratedBox(
          decoration: const BoxDecoration(
            boxShadow: [
              BoxShadow(
                color: AppMotion.pageShadow,
                blurRadius: 16,
                offset: Offset(-2, 0),
              ),
            ],
          ),
          child: child,
        ),
      ),
    );
    return route == null
        ? slide
        : BackGestureFollower(route: route, child: slide);
  },
);

/// Lets Android's system back swipe (predictive back, API 34+; the manifest
/// opts in with enableOnBackInvokedCallback) drive [route]'s transition: the
/// page follows the finger, and letting go early cancels the pop. Material's
/// own predictive-back builder does this for ordinary routes; this does it
/// for pages with their own transition, like [chatPage]. Where the system
/// sends no gesture (iOS, desktop, older Android, the back button) it does
/// nothing and back pops as usual.
class BackGestureFollower extends StatefulWidget {
  const BackGestureFollower({
    super.key,
    required this.route,
    required this.child,
  });

  final ModalRoute<dynamic> route;
  final Widget child;

  @override
  State<BackGestureFollower> createState() => _BackGestureFollowerState();
}

class _BackGestureFollowerState extends State<BackGestureFollower>
    with WidgetsBindingObserver {
  /// Whether this follower took the current gesture.
  bool _active = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  bool handleStartBackGesture(PredictiveBackEvent backEvent) {
    final route = widget.route;
    // Only the top page takes the gesture; a button press just pops.
    _active =
        !backEvent.isButtonEvent && route.isCurrent && route.popGestureEnabled;
    if (_active) route.handleStartBackGesture(progress: 1 - backEvent.progress);
    return _active;
  }

  @override
  void handleUpdateBackGestureProgress(PredictiveBackEvent backEvent) {
    if (_active) {
      widget.route.handleUpdateBackGestureProgress(
        progress: 1 - backEvent.progress,
      );
    }
  }

  @override
  void handleCancelBackGesture() {
    if (!_active) return;
    _active = false;
    widget.route.handleCancelBackGesture();
  }

  @override
  void handleCommitBackGesture() {
    if (!_active) return;
    _active = false;
    widget.route.handleCommitBackGesture();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

/// The bar above an open conversation: [avatar], [title] over [subtitle],
/// and [actions], on the card color with a line below.
class ChatHeaderBar extends StatelessWidget implements PreferredSizeWidget {
  const ChatHeaderBar({
    super.key,
    this.leading,
    this.avatar,
    this.title,
    this.subtitle,
    this.onTap,
    this.actions = const [],
  });

  /// Tapping the avatar and title, e.g. to open the person's profile.
  final VoidCallback? onTap;

  final Widget? leading;
  final Widget? avatar;
  final String? title;
  final String? subtitle;
  final List<Widget> actions;

  @override
  Size get preferredSize => const Size.fromHeight(64);

  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final t = title;
    final canPop = Navigator.canPop(context);
    return AppBar(
      automaticallyImplyLeading: leading == null && canPop,
      leading: leading,
      toolbarHeight: 64,
      backgroundColor: c.card,
      titleSpacing: leading == null && !canPop ? 16 : 0,
      shape: Border(bottom: BorderSide(color: c.border)),
      title: t == null
          ? null
          : _tappable(
              Row(
                children: [
                  if (avatar != null) ...[avatar!, const SizedBox(width: 12)],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          t,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                            color: c.ink,
                          ),
                        ),
                        if (subtitle != null)
                          Text(
                            subtitle!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 12, color: c.muted),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
      actions: actions,
    );
  }

  Widget _tappable(Widget child) => onTap == null
      ? child
      : Semantics(
          button: true,
          label: title == null ? null : "$title's profile",
          child: InkWell(
            borderRadius: BorderRadius.circular(8),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: child,
            ),
          ),
        );
}
