import 'package:firebase_auth/firebase_auth.dart';
import 'package:google_sign_in/google_sign_in.dart';

import '../../domain/models/app_user.dart';
import '../../utils/platform_support.dart';

/// Thin wrapper around Firebase Auth that hides per-platform sign-in flows.
class AuthService {
  AuthService({FirebaseAuth? auth, GoogleSignIn? googleSignIn})
    : _auth = auth ?? FirebaseAuth.instance,
      _googleSignIn = googleSignIn ?? GoogleSignIn.instance;

  final FirebaseAuth _auth;
  final GoogleSignIn _googleSignIn;
  bool _googleInitialized = false;

  Stream<User?> userChanges() => _auth.userChanges();

  User? get currentUser => _auth.currentUser;

  /// The signed-in user as the server has them now: the name and photo may
  /// have been changed on another device or the website.
  Future<User?> reloadUser() async {
    await _auth.currentUser?.reload();
    return _auth.currentUser;
  }

  Future<void> signInWithEmail(String email, String password) =>
      _auth.signInWithEmailAndPassword(email: email, password: password);

  Future<User> signUpWithEmail(
    String email,
    String password,
    String displayName,
  ) async {
    final cred = await _auth.createUserWithEmailAndPassword(
      email: email,
      password: password,
    );
    final user = cred.user!;
    await user.updateDisplayName(displayName);
    await user.reload();
    return _auth.currentUser ?? user;
  }

  /// Whether the current ID token carries the `ageOk` claim (the API sets
  /// it once a saved birth date makes the person 18 or over; see
  /// docs/specifications/contracts/account-gate.md). From the cached
  /// token, no refresh. False when signed out or the token can't be read.
  Future<bool> ageOk() async {
    try {
      final result = await _auth.currentUser?.getIdTokenResult();
      return result?.claims?['ageOk'] == true;
    } on Exception {
      return false;
    }
  }

  /// Firebase's own verification email (the only email besides password
  /// reset that Stall 10 causes).
  Future<void> sendEmailVerification() async {
    await _auth.currentUser?.sendEmailVerification();
  }

  /// Whether the signed-in user's email is verified, as of the last reload.
  bool get emailVerified => _auth.currentUser?.emailVerified ?? false;

  /// Asks Firebase again whether the email is verified, then takes a new
  /// ID token so the `email_verified` claim reaches the API and the rules.
  /// Returns the answer.
  Future<bool> reloadVerified() async {
    final user = _auth.currentUser;
    if (user == null) return false;
    await user.reload();
    final fresh = _auth.currentUser ?? user;
    if (fresh.emailVerified) await fresh.getIdToken(true);
    return fresh.emailVerified;
  }

  Future<void> sendPasswordReset(String email) =>
      _auth.sendPasswordResetEmail(email: email);

  Future<void> signInWithGoogle() async {
    await _auth.signInWithCredential(await _googleCredential());
  }

  /// How the user confirms it's them: their password if they have one,
  /// else Google, else Apple.
  SignInMethod? get reauthMethod {
    final ids = {
      for (final p in _auth.currentUser?.providerData ?? const <UserInfo>[])
        p.providerId,
    };
    if (ids.contains(EmailAuthProvider.PROVIDER_ID)) {
      return SignInMethod.password;
    }
    if (ids.contains(GoogleAuthProvider.PROVIDER_ID)) {
      return SignInMethod.google;
    }
    if (ids.contains(AppleAuthProvider.PROVIDER_ID)) return SignInMethod.apple;
    return null;
  }

  /// Signs the current user in again, as Firebase requires before deleting
  /// an account. [password] is needed for [SignInMethod.password].
  Future<void> reauthenticate({String? password}) async {
    final user = _auth.currentUser;
    if (user == null) throw Exception('Not signed in.');
    switch (reauthMethod) {
      case SignInMethod.password:
        await user.reauthenticateWithCredential(
          EmailAuthProvider.credential(
            email: user.email ?? '',
            password: password ?? '',
          ),
        );
      case SignInMethod.google:
        await user.reauthenticateWithCredential(await _googleCredential());
      case SignInMethod.apple:
        await user.reauthenticateWithProvider(AppleAuthProvider());
      case null:
        throw Exception("Your sign-in method can't confirm it's you here.");
    }
    // A new ID token, so the API sees the new sign-in time.
    await _auth.currentUser?.getIdToken(true);
  }

  /// Confirms [current] and sets [next] as the password. Firebase wants a
  /// recent sign-in for this, so it signs in again with [current] first.
  Future<void> changePassword({
    required String current,
    required String next,
  }) async {
    final user = _auth.currentUser;
    if (user == null) throw Exception('Not signed in.');
    await user.reauthenticateWithCredential(
      EmailAuthProvider.credential(email: user.email ?? '', password: current),
    );
    await user.updatePassword(next);
  }

  Future<OAuthCredential> _googleCredential() async {
    if (!PlatformSupport.googleSignIn) {
      throw Exception('Google sign-in is not supported on this platform.');
    }
    if (!_googleInitialized) {
      await _googleSignIn.initialize();
      _googleInitialized = true;
    }
    final account = await _googleSignIn.authenticate();
    return GoogleAuthProvider.credential(
      idToken: account.authentication.idToken,
    );
  }

  Future<void> signInWithApple() async {
    final provider = AppleAuthProvider()
      ..addScope('email')
      ..addScope('name');
    await _auth.signInWithProvider(provider);
  }

  Future<void> updateDisplayName(String name) async {
    await _auth.currentUser?.updateDisplayName(name);
    await _auth.currentUser?.reload();
  }

  /// The profile picture everyone sees; null removes it.
  Future<void> updatePhotoUrl(String? url) async {
    await _auth.currentUser?.updatePhotoURL(url);
    await _auth.currentUser?.reload();
  }

  Future<void> signOut() async {
    if (_googleInitialized) await _googleSignIn.signOut();
    await _auth.signOut();
  }
}
