package com.example.shopcraft.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val ShopCraftColorScheme = lightColorScheme(
    primary = Color(0xFF1F6E5C),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFD2EFE6),
    onPrimaryContainer = Color(0xFF0A2E25),
    secondary = Color(0xFFE07A3F),
    onSecondary = Color.White,
    background = Color(0xFFF7F9F8),
    onBackground = Color(0xFF18201D),
    surface = Color.White,
    onSurface = Color(0xFF18201D),
    error = Color(0xFFBA1A1A)
)

@Composable
fun ShopCraftTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = ShopCraftColorScheme,
        content = content
    )
}
