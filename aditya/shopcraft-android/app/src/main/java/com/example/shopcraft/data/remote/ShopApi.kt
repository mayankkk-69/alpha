package com.example.shopcraft.data.remote

import com.example.shopcraft.data.model.AuthResponse
import com.example.shopcraft.data.model.CartAddRequest
import com.example.shopcraft.data.model.CartResponse
import com.example.shopcraft.data.model.CartUpdateRequest
import com.example.shopcraft.data.model.HealthConfig
import com.example.shopcraft.data.model.LoginRequest
import com.example.shopcraft.data.model.MessageResponse
import com.example.shopcraft.data.model.Order
import com.example.shopcraft.data.model.Product
import com.example.shopcraft.data.model.RegisterRequest
import com.example.shopcraft.data.model.User
import okhttp3.MultipartBody
import okhttp3.RequestBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

interface ShopApi {

    // Health & config
    @GET("/")
    suspend fun getHealth(): HealthConfig

    // Auth
    @POST("api/auth/register")
    suspend fun register(@Body request: RegisterRequest): AuthResponse

    @POST("api/auth/login")
    suspend fun login(@Body request: LoginRequest): AuthResponse

    @GET("api/auth/me")
    suspend fun getMe(): User

    // Products
    @GET("api/products")
    suspend fun getProducts(@Query("q") query: String? = null): List<Product>

    @GET("api/products/{id}")
    suspend fun getProductById(@Path("id") id: Int): Product

    @Multipart
    @POST("api/products")
    suspend fun registerProduct(
        @Part("name") name: RequestBody,
        @Part("description") description: RequestBody,
        @Part("price") price: RequestBody,
        @Part("stock") stock: RequestBody,
        @Part image: MultipartBody.Part? = null
    ): Product

    @Multipart
    @PUT("api/products/{id}")
    suspend fun updateProduct(
        @Path("id") id: Int,
        @Part("name") name: RequestBody,
        @Part("description") description: RequestBody,
        @Part("price") price: RequestBody,
        @Part("stock") stock: RequestBody,
        @Part image: MultipartBody.Part? = null
    ): Product

    @DELETE("api/products/{id}")
    suspend fun deleteProduct(@Path("id") id: Int): MessageResponse

    // Cart
    @GET("api/cart")
    suspend fun getCart(): CartResponse

    @POST("api/cart")
    suspend fun addToCart(@Body request: CartAddRequest): CartResponse

    @PUT("api/cart/{productId}")
    suspend fun updateCartItem(
        @Path("productId") productId: Int,
        @Body request: CartUpdateRequest
    ): CartResponse

    @DELETE("api/cart/{productId}")
    suspend fun removeFromCart(@Path("productId") productId: Int): CartResponse

    @DELETE("api/cart")
    suspend fun clearCart(): CartResponse

    // Orders
    @POST("api/orders")
    suspend fun placeOrder(): Order

    @GET("api/orders")
    suspend fun getOrders(): List<Order>

    @GET("api/orders/{id}")
    suspend fun getOrderById(@Path("id") id: Int): Order
}
