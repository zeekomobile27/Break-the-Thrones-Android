package com.zeekoltd.breakthethrones

internal object AccountMessages {
    fun cancelled(error: Exception?): Boolean = error is androidx.credentials.exceptions.GetCredentialCancellationException
    fun signInTitle() = LanguageManager.tr("تعذر تسجيل الدخول", "Couldn't sign in")
    fun signInError(error: Exception?): String {
        if (error != null && !cancelled(error)) android.util.Log.w("BTTAccount", "Account operation failed: ${error.javaClass.simpleName}; ${(error as? com.google.firebase.auth.FirebaseAuthException)?.errorCode.orEmpty()}")
        return when {
            error is FirebaseAccountRepository.EmailVerificationRequired -> if (error.mailSent)
                LanguageManager.tr("أرسلنا رابط تأكيد إلى بريدك. افتح الرابط ثم سجّل الدخول مرة أخرى.", "We sent a verification link to your email. Open it, then sign in again.")
                else LanguageManager.tr("أكد بريدك الإلكتروني قبل تسجيل الدخول. حاول مرة أخرى لإرسال رابط التأكيد.", "Verify your email before signing in. Try again to send a verification link.")
            error is com.google.firebase.auth.FirebaseAuthException -> when (error.errorCode) {
                "ERROR_INVALID_EMAIL" -> LanguageManager.tr("أدخل بريدًا إلكترونيًا صحيحًا.", "Enter a valid email address.")
                "ERROR_INVALID_CREDENTIAL", "ERROR_WRONG_PASSWORD", "ERROR_USER_NOT_FOUND", "ERROR_INVALID_LOGIN_CREDENTIALS" -> LanguageManager.tr("البريد الإلكتروني أو كلمة المرور غير صحيحة.", "The email or password is incorrect.")
                "ERROR_EMAIL_ALREADY_IN_USE" -> LanguageManager.tr("هذا البريد مسجل بالفعل. سجّل الدخول أو استعد كلمة المرور.", "This email is already registered. Sign in or reset your password.")
                "ERROR_WEAK_PASSWORD" -> LanguageManager.tr("اختر كلمة مرور أقوى.", "Choose a stronger password.")
                "ERROR_TOO_MANY_REQUESTS" -> LanguageManager.tr("محاولات كثيرة. حاول لاحقًا.", "Too many attempts. Try again later.")
                else -> LanguageManager.tr("تعذرت العملية. حاول مرة أخرى.", "Couldn't complete the request. Try again.")
            }
            cancelled(error) -> LanguageManager.tr("أُلغيت العملية.", "The request was cancelled.")
            error is com.google.firebase.FirebaseNetworkException -> LanguageManager.tr("تحقق من اتصال الإنترنت وحاول مرة أخرى.", "Check your internet connection and try again.")
            error is androidx.credentials.exceptions.NoCredentialException -> LanguageManager.tr("لم نجد حساب جوجل متاحًا. أضف حسابًا إلى هاتفك وحاول مرة أخرى.", "No Google account was found. Add an account to your device and try again.")
            else -> LanguageManager.tr("لم تكتمل العملية. حاول مرة أخرى أو تواصل مع الدعم إذا استمرت المشكلة.", "We couldn't complete the request. Try again or contact support if the problem continues.")
        }
    }
}
