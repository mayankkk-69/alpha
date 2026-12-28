package com.example.shopcraft.data.repository

import com.example.shopcraft.data.local.TokenStore
import com.example.shopcraft.data.model.AuthResponse
import com.example.shopcraft.data.model.CartAddRequest
import com.example.shopcraft.data.model.CartResponse
import com.example.shopcraft.data.model.CartUpdateRequest
import com.example.shopcraft.data.model.HealthConfig
import com.example.shopcraft.data.model.LoginRequest
import com.example.shopcraft.data.model.Order
import com.example.shopcraft.data.model.Product
import com.example.shopcraft.data.model.RegisterRequest
import com.example.shopcraft.data.remote.ShopApi
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody

class ShopRepository(
    private val api: ShopApi,
    private val tokenStore: TokenStore
) {
    suspend fun getHealth(): HealthConfig = api.getHealth()

    suspend fun getProducts(query: String? = null): List<Product> =
        api.getProducts(query?.takeIf { it.isNotBlank() })

    suspend fun getProductById(id: Int): Product = api.getProductById(id)

    suspend fun registerProduct(
        name: String,
        description: String,
        price: Double,
        stock: Int,
        imagePart: MultipartBody.Part? = null
    ): Product {
        val textType = "text/plain".toMediaTypeOrNull()
        return api.registerProduct(
            name = name.toRequestBody(textType),
            description = description.toRequestBody(textType),
            price = price.toString().toRequestBody(textType),
            stock = stock.toString().toRequestBody(textType),
            image = imagePart
        )
    }

    suspend fun updateProduct(
        id: Int,
        name: String,
        description: String,
        price: Double,
        stock: Int,
        imagePart: MultipartBody.Part? = null
    ): Product {
        val textType = "text/plain".toMediaTypeOrNull()
        return api.updateProduct(
            id = id,
            name = name.toRequestBody(textType),
            description = description.toRequestBody(textType),
            price = price.toString().toRequestBody(textType),
            stock = stock.toString().toRequestBody(textType),
            image = imagePart
        )
    }

    suspend fun deleteProduct(id: Int) = api.deleteProduct(id)

    suspend fun register(name: String, email: String, password: String, role: String): AuthResponse {
        val response = api.register(RegisterRequest(name, email, password, role))
        tokenStore.saveSession(
            token = response.token,
            userId = response.user.id,
            name = response.user.name,
            email = response.user.email,
            role = response.user.role
        )
        return response
    }

    suspend fun login(email: String, password: String): AuthResponse {
        val response = api.login(LoginRequest(email, password))
        tokenStore.saveSession(
            token = response.token,
            userId = response.user.id,
            name = response.user.name,
            email = response.user.email,
            role = response.user.role
        )
        return response
    }

    suspend fun logout() = tokenStore.clearSession()

    suspend fun getCart(): CartResponse = api.getCart()

    suspend fun addToCart(productId: Int, quantity: Int = 1): CartResponse =
        api.addToCart(CartAddRequest(productId, quantity))

    suspend fun updateCartItem(productId: Int, quantity: Int): CartResponse =
        api.updateCartItem(productId, CartUpdateRequest(quantity))

    suspend fun removeFromCart(productId: Int): CartResponse = api.removeFromCart(productId)

    suspend fun placeOrder(): Order = api.placeOrder()

    suspend fun getOrders(): List<Order> = api.getOrders()
}
