package com.zeekoltd.breakthethrones

internal object AccountMessages {
    fun cancelled(error: Exception?): Boolean = error is androidx.credentials.exceptions.GetCredentialCancellationException
    fun signInTitle() = LanguageManager.tr("تعذر تسجيل الدخول", "Couldn't sign in")
    fun signInError(error: Exception?): String {
        if (error != null && !cancelled(error)) android.util.Log.w("BTTAccount", "Account operation failed: ${error.javaClass.simpleName}; ${(error as? com.google.firebase.auth.FirebaseAuthException)?.errorCode.orEmpty()}")
        return when {
            cancelled(error) -> LanguageManager.tr("أُلغيت العملية.", "The request was cancelled.")
            error is com.google.firebase.FirebaseNetworkException -> LanguageManager.tr("تحقق من اتصال الإنترنت وحاول مرة أخرى.", "Check your internet connection and try again.")
            error is androidx.credentials.exceptions.NoCredentialException -> LanguageManager.tr("لم نجد حساب جوجل متاحًا. أضف حسابًا إلى هاتفك وحاول مرة أخرى.", "No Google account was found. Add an account to your device and try again.")
            else -> LanguageManager.tr("لم تكتمل العملية. حاول مرة أخرى أو تواصل مع الدعم إذا استمرت المشكلة.", "We couldn't complete the request. Try again or contact support if the problem continues.")
        }
    }
}
