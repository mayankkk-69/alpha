package com.example.shopcraft.data.model

import com.google.gson.annotations.SerializedName

data class HealthConfig(
    val status: String,
    val message: String,
    val currency: String,
    @SerializedName("tax_rate") val taxRate: Double
)

data class User(
    val id: Int,
    val name: String,
    val email: String,
    val role: String, // "buyer" or "seller"
    @SerializedName("created_at") val createdAt: String? = null
)

data class RegisterRequest(
    val name: String,
    val email: String,
    val password: String,
    val role: String = "buyer"
)

data class LoginRequest(
    val email: String,
    val password: String
)

data class AuthResponse(
    val token: String,
    val user: User
)

data class Product(
    val id: Int,
    @SerializedName("seller_id") val sellerId: Int? = null,
    val name: String,
    val description: String? = null,
    val price: Double,
    val stock: Int,
    @SerializedName("image_url") val imageUrl: String? = null,
    @SerializedName("created_at") val createdAt: String? = null,
    @SerializedName("updated_at") val updatedAt: String? = null
)

data class CartAddRequest(
    @SerializedName("product_id") val productId: Int,
    val quantity: Int
)

data class CartUpdateRequest(
    val quantity: Int
)

data class CartItem(
    val id: Int,
    @SerializedName("product_id") val productId: Int,
    val name: String,
    val price: Double,
    val stock: Int,
    @SerializedName("image_url") val imageUrl: String? = null,
    val quantity: Int,
    @SerializedName("line_total") val lineTotal: Double? = null
)

data class CartResponse(
    val items: List<CartItem>,
    val currency: String = "INR",
    val subtotal: Double,
    @SerializedName("tax_rate") val taxRate: Double,
    @SerializedName("tax_amount") val taxAmount: Double,
    @SerializedName("total_amount") val totalAmount: Double
)

data class OrderItem(
    val id: Int? = null,
    @SerializedName("order_id") val orderId: Int? = null,
    @SerializedName("product_id") val productId: Int,
    val name: String? = null,
    @SerializedName("image_url") val imageUrl: String? = null,
    val quantity: Int,
    @SerializedName("unit_price") val unitPrice: Double,
    @SerializedName("line_total") val lineTotal: Double? = null
)

data class Order(
    val id: Int,
    @SerializedName("user_id") val userId: Int,
    val currency: String = "INR",
    val subtotal: Double,
    @SerializedName("tax_rate") val taxRate: Double? = null,
    @SerializedName("tax_amount") val taxAmount: Double,
    @SerializedName("total_amount") val totalAmount: Double,
    val status: String,
    @SerializedName("created_at") val createdAt: String? = null,
    val items: List<OrderItem> = emptyList()
)

data class MessageResponse(
    val message: String
)
