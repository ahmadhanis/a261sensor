import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../services/auth_service.dart';

class LoginPage extends StatefulWidget {
  const LoginPage({super.key});

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _createAccount = false;
  bool _busy = false;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message)),
    );
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      if (_createAccount) {
        await createAccount(
          _emailController.text,
          _passwordController.text,
        );
      } else {
        await signIn(_emailController.text, _passwordController.text);
      }
      // AuthGate sees the signed-in user and opens MonitorPage.
    } on FirebaseAuthException catch (error) {
      final message = switch (error.code) {
        'email-already-in-use' => 'That email already has an account.',
        'weak-password' => 'Choose a stronger password.',
        'invalid-email' => 'Enter a valid email address.',
        'invalid-credential' => 'Email or password is incorrect.',
        _ => 'Could not complete sign-in. Check your connection and try again.',
      };
      _showMessage(message);
    } catch (_) {
      _showMessage('Something went wrong. Please try again.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _resetPassword() async {
    final email = _emailController.text.trim();
    if (email.isEmpty) {
      _showMessage('Enter your email first, then tap Forgot password.');
      return;
    }
    try {
      await sendResetEmail(email);
      _showMessage('Password reset email sent. Check your inbox.');
    } on FirebaseAuthException {
      _showMessage('Could not send the reset email. Check the address and try again.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final action = _createAccount ? 'Create account' : 'Sign in';
    return Scaffold(
      appBar: AppBar(title: const Text('RoomSense')),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(_createAccount ? 'Create your student account' : 'Welcome back',
                    style: Theme.of(context).textTheme.headlineSmall),
                  const SizedBox(height: 20),
                  TextFormField(
                    controller: _emailController,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(labelText: 'Email address'),
                    validator: (value) => value == null || !value.contains('@')
                        ? 'Enter a valid email address.' : null,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _passwordController,
                    obscureText: true,
                    decoration: const InputDecoration(labelText: 'Password'),
                    validator: (value) => value == null || value.length < 6
                        ? 'Use at least 6 characters.' : null,
                  ),
                  const SizedBox(height: 20),
                  FilledButton(
                    onPressed: _busy ? null : _submit,
                    child: Text(_busy ? 'Please wait…' : action),
                  ),
                  if (!_createAccount)
                    TextButton(
                      onPressed: _busy ? null : _resetPassword,
                      child: const Text('Forgot password?'),
                    ),
                  TextButton(
                    onPressed: _busy ? null : () => setState(() {
                      _createAccount = !_createAccount;
                    }),
                    child: Text(_createAccount
                        ? 'I already have an account'
                        : 'Create a new account'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
