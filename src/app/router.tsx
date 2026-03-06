import { createBrowserRouter, Navigate } from 'react-router-dom'

import { AppShell } from '@/app/layouts/app-shell'
import { LoginPage } from '@/app/pages/login-page'
import { ProtectedRoute } from '@/app/routes/protected-route'

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: '/',
        element: <AppShell />,
        children: [
          {
            index: true,
            lazy: async () => {
              const { DashboardPage } = await import('@/app/pages/dashboard-page')
              return { Component: DashboardPage }
            },
          },
          {
            path: 'inventory',
            lazy: async () => {
              const { InventoryPage } = await import('@/app/pages/inventory-page')
              return { Component: InventoryPage }
            },
          },
          {
            path: 'recipes',
            lazy: async () => {
              const { RecipesPage } = await import('@/app/pages/recipes-page')
              return { Component: RecipesPage }
            },
          },
          {
            path: 'brew',
            lazy: async () => {
              const { BrewDayPage } = await import('@/app/pages/brew-day-page')
              return { Component: BrewDayPage }
            },
          },
          {
            path: 'yeast-bank',
            lazy: async () => {
              const { YeastBankPage } = await import('@/app/pages/yeast-bank-page')
              return { Component: YeastBankPage }
            },
          },
          {
            path: 'water-chem',
            lazy: async () => {
              const { WaterChemPage } = await import('@/app/pages/water-chem-page')
              return { Component: WaterChemPage }
            },
          },
          {
            path: 'cart',
            lazy: async () => {
              const { ShoppingCartPage } = await import('@/app/pages/shopping-cart-page')
              return { Component: ShoppingCartPage }
            },
          },
        ],
      },
    ],
  },
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
])
