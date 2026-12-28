package com.example.shopcraft.data.remote

import android.content.Context
import com.example.shopcraft.data.local.TokenStore
import kotlinx.coroutines.runBlocking
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit

object RetrofitClient {

    /**
     * IMPORTANT: Replace this with your laptop's Wi-Fi IPv4 address from `ipconfig`
     * (must end with a trailing slash).
     * Example: "http://192.168.1.12:5000/"
     * If using the Android Emulator instead of a phone, use: "http://10.0.2.2:5000/"
     */
    const val BASE_URL = "http:// 192.168.1.29/"

    @Volatile
    private var cachedApi: ShopApi? = null

    fun fullImageUrl(relativePath: String?): String? {
        if (relativePath.isNullOrBlank()) return null
        if (relativePath.startsWith("http://") || relativePath.startsWith("https://")) {
            return relativePath
        }
        return BASE_URL.trimEnd('/') + "/" + relativePath.trimStart('/')
    }

    fun getApi(context: Context): ShopApi {
        return cachedApi ?: synchronized(this) {
            cachedApi ?: buildApi(TokenStore(context.applicationContext)).also {
                cachedApi = it
            }
        }
    }

    private fun buildApi(tokenStore: TokenStore): ShopApi {
        val authInterceptor = Interceptor { chain ->
            val token = runBlocking { tokenStore.getToken() }
            val requestBuilder = chain.request().newBuilder()
            if (!token.isNullOrBlank()) {
                requestBuilder.addHeader("Authorization", "Bearer $token")
            }
            chain.proceed(requestBuilder.build())
        }

        val loggingInterceptor = HttpLoggingInterceptor().apply {
            level = HttpLoggingInterceptor.Level.BODY
        }

        val okHttpClient = OkHttpClient.Builder()
            .addInterceptor(authInterceptor)
            .addInterceptor(loggingInterceptor)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .build()

        return Retrofit.Builder()
            .baseUrl(BASE_URL)
            .client(okHttpClient)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(ShopApi::class.java)
    }
}
