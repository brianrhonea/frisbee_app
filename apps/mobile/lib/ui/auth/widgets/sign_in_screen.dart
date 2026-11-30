import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../../domain/models/username.dart';
import '../../../routing/routes.dart';
import '../../core/themes/theme.dart';
import '../../core/ui/app_button.dart';
import '../../core/ui/error_message.dart';
import '../view_models/sign_in_viewmodel.dart';
import 'auth_layout.dart';
import 'auth_showcase.dart';
import 'legal_links_row.dart';
import 'password_field.dart';

/// Keys of the round Google and Apple buttons (for tests).
const signInGoogleKey = Key('sign-in-google');
const signInAppleKey = Key('sign-in-apple');

/// Sign in, one thing at a time: step 1 asks for the email or username,
/// step 2 for the password. Step 1 never checks whether the account exists
/// (no account enumeration); errors come only after "Sign in", as before.
class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key, required this.viewModel});

  final SignInViewModel viewModel;

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final _formKey = GlobalKey<FormState>();
  // Both fields stay in the tree on both steps (the one not shown is
  // offstage), so the password manager sees the whole sign-in form.
  final _emailKey = GlobalKey<FormFieldState<String>>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _emailFocus = FocusNode();
  final _passwordFocus = FocusNode();

  /// 0: email or username. 1: password.
  int _step = 0;

  SignInViewModel get vm => widget.viewModel;

  @override
  void initState() {
    super.initState();
    vm.signIn.addListener(_onResult);
    vm.signInWithGoogle.addListener(_onResult);
    vm.signInWithApple.addListener(_onResult);
    vm.sendPasswordReset.addListener(_onReset);
    _emailFocus.addListener(_onFocus);
    // E.g. "Account deleted successfully", once the page is up.
    if (vm.takeNotice() case final notice?) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) showSnackBar(context, notice);
      });
    }
  }

  @override
  void dispose() {
    vm.signIn.removeListener(_onResult);
    vm.signInWithGoogle.removeListener(_onResult);
    vm.signInWithApple.removeListener(_onResult);
    vm.sendPasswordReset.removeListener(_onReset);
    _emailFocus.removeListener(_onFocus);
    _email.dispose();
    _password.dispose();
    _emailFocus.dispose();
    _passwordFocus.dispose();
    super.dispose();
  }

  /// The showcase pauses while the field has focus.
  void _onFocus() => setState(() {});

  // Success navigates via the router's auth redirect; only errors need UI.
  void _onResult() {
    // Tell the password manager the sign-in worked, so it offers to save.
    if (vm.signIn.completed) TextInput.finishAutofillContext();
    final error = vm.lastError;
    if (error != null) {
      showErrorSnackBar(context, error);
      vm.signIn.clearResult();
      vm.signInWithGoogle.clearResult();
      vm.signInWithApple.clearResult();
    }
  }

  void _onReset() {
    final cmd = vm.sendPasswordReset;
    if (cmd.completed) {
      showSnackBar(context, 'Password reset email sent.');
      cmd.clearResult();
    } else if (cmd.error) {
      showErrorSnackBar(context, cmd.result);
      cmd.clearResult();
    }
  }

  /// Step 1's button. If the platform already filled the password in, go
  /// straight to signing in; otherwise show the password step.
  void _continue() {
    if (!(_emailKey.currentState?.validate() ?? false)) return;
    if (_password.text.isNotEmpty) {
      _submit();
      return;
    }
    setState(() => _step = 1);
    _focusAfterFrame(_passwordFocus);
  }

  /// Back to step 1 with the identifier kept. The password is cleared, so
  /// "Continue" shows the password step again.
  void _change() {
    _password.clear();
    setState(() => _step = 0);
    _focusAfterFrame(_emailFocus);
  }

  void _focusAfterFrame(FocusNode node) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) node.requestFocus();
    });
  }

  void _submit() {
    if (!_formKey.currentState!.validate()) return;
    vm.signIn.execute((email: _email.text, password: _password.text));
  }

  void _forgotPassword() {
    if (!isEmail(_email.text)) {
      showSnackBar(context, 'Enter your email to reset your password.');
      return;
    }
    vm.sendPasswordReset.execute(_email.text);
  }

  @override
  Widget build(BuildContext context) {
    final second = _step == 1;
    final listenable = Listenable.merge([
      vm.signIn,
      vm.signInWithGoogle,
      vm.signInWithApple,
    ]);
    return PopScope(
      // Back on the password step goes to the first step, not off the page.
      canPop: !second,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _change();
      },
      child: AuthLayout(
        title: second ? 'Welcome back' : 'Sign in',
        compactHeader: !second,
        anchorBottom: true,
        showcase: second ? null : AuthShowcase(paused: _emailFocus.hasFocus),
        footer: ListenableBuilder(
          listenable: listenable,
          builder: (context, _) => _footer(context, second),
        ),
        child: ListenableBuilder(
          listenable: listenable,
          builder: (context, _) => _form(context, second),
        ),
      ),
    );
  }

  Widget _footer(BuildContext context, bool second) {
    final c = AppColors.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!second)
          TextButton(
            onPressed: vm.busy ? null : () => context.go(Routes.signUp),
            child: Text.rich(
              TextSpan(
                text: 'New to Hylite? ',
                style: AppText.body.copyWith(color: c.muted),
                children: [
                  TextSpan(
                    text: 'Create an account',
                    style: AppText.bodyStrong.copyWith(color: c.accent),
                  ),
                ],
              ),
            ),
          ),
        const LegalLinksRow(),
      ],
    );
  }

  Widget _form(BuildContext context, bool second) {
    final busy = vm.busy;
    final c = AppColors.of(context);
    return Form(
      key: _formKey,
      child: AutofillGroup(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (second) _who(context),
            // Offstage, not removed, on step 2: it stays in the autofill
            // group with its value.
            Offstage(
              offstage: second,
              child: ExcludeFocus(
                excluding: second,
                child: TextFormField(
                  key: _emailKey,
                  controller: _email,
                  focusNode: _emailFocus,
                  decoration: const InputDecoration(
                    labelText: 'Email or username',
                  ),
                  keyboardType: TextInputType.emailAddress,
                  autocorrect: false,
                  autofillHints: const [
                    AutofillHints.username,
                    AutofillHints.email,
                  ],
                  textInputAction: TextInputAction.go,
                  onFieldSubmitted: (_) => _continue(),
                  validator: (v) => (v == null || v.trim().length < 3)
                      ? 'Enter your email or username'
                      : null,
                ),
              ),
            ),
            // Offstage on step 1, so a password the platform fills in there
            // is kept.
            Offstage(
              offstage: !second,
              child: ExcludeFocus(
                excluding: !second,
                child: PasswordField(
                  controller: _password,
                  focusNode: _passwordFocus,
                  label: 'Password',
                  autofillHints: const [AutofillHints.password],
                  onFieldSubmitted: (_) => _submit(),
                  validator: (v) =>
                      (v == null || v.isEmpty) ? 'Enter your password' : null,
                ),
              ),
            ),
            if (second)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  style: TextButton.styleFrom(foregroundColor: c.accent),
                  onPressed: busy ? null : _forgotPassword,
                  child: const Text('Forgot password?'),
                ),
              ),
            const SizedBox(height: 16),
            if (second)
              AppButton.primary(
                'Sign in',
                expand: true,
                loading: vm.signIn.running,
                onPressed: busy ? null : _submit,
              )
            else ...[
              AppButton.primary(
                'Continue',
                expand: true,
                onPressed: busy ? null : _continue,
              ),
              if (vm.showGoogle || vm.showApple) _social(context, busy),
            ],
          ],
        ),
      ),
    );
  }

  /// The identifier entered on step 1, with a link back to change it.
  Widget _who(BuildContext context) {
    final c = AppColors.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        children: [
          Expanded(
            child: Text(
              _email.text.trim(),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: AppText.bodyStrong.copyWith(color: c.ink),
            ),
          ),
          TextButton(
            style: TextButton.styleFrom(foregroundColor: c.accent),
            onPressed: vm.busy ? null : _change,
            child: const Text('Change'),
          ),
        ],
      ),
    );
  }

  Widget _social(BuildContext context, bool busy) {
    final c = AppColors.of(context);
    Widget button(
      Key key,
      String label,
      IconData icon,
      VoidCallback onPressed,
    ) => IconButton.outlined(
      key: key,
      // The label is the button's semantics label: "Continue with
      // Google" is what a screen reader says.
      icon: Icon(icon, semanticLabel: label),
      iconSize: 24,
      onPressed: busy ? null : onPressed,
      style: IconButton.styleFrom(
        minimumSize: const Size(48, 48),
        shape: const CircleBorder(),
        foregroundColor: c.ink,
        side: BorderSide(color: c.border2),
      ),
    );
    return Padding(
      padding: const EdgeInsets.only(top: 20),
      child: Column(
        children: [
          Text(
            'or continue with',
            style: AppText.secondary.copyWith(color: c.muted),
          ),
          const SizedBox(height: 8),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 16,
            children: [
              if (vm.showGoogle)
                button(
                  signInGoogleKey,
                  'Continue with Google',
                  Icons.g_mobiledata,
                  vm.signInWithGoogle.execute,
                ),
              if (vm.showApple)
                button(
                  signInAppleKey,
                  'Continue with Apple',
                  Icons.apple,
                  vm.signInWithApple.execute,
                ),
            ],
          ),
        ],
      ),
    );
  }
}
