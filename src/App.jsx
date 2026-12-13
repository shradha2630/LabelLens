
import { Route, Routes } from 'react-router-dom'
import AppShell from './components/AppShell.jsx'
import { Button, EmptyState } from './components/DesignSystem.jsx'
import AskPage from './pages/AskPage.jsx'
import ComparePage from './pages/ComparePage.jsx'
import HistoryPage from './pages/HistoryPage.jsx'
import HomePage from './pages/HomePage.jsx'
import IngredientDetailPage from './pages/IngredientDetailPage.jsx'
import PreferencesPage from './pages/PreferencesPage.jsx'
import ProcessingPage from './pages/ProcessingPage.jsx'
import ProductDashboardPage from './pages/ProductDashboardPage.jsx'
import ProductDetailsPage from './pages/ProductDetailsPage.jsx'
import ScanPage from './pages/ScanPage.jsx'
import TransparencyPage from './pages/TransparencyPage.jsx'
import './App.css'

function NotFoundPage() {
  return (
    <main className="page">
      <EmptyState icon="search_off" title="This page is not here">The address may have changed.</EmptyState>
      <Button to="/">Return home</Button>
    </main>
  )
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="scan" element={<ScanPage />} />
        <Route path="scan/processing" element={<ProcessingPage />} />
        <Route path="analysis" element={<ProductDashboardPage />} />
        <Route path="products/:scanId" element={<ProductDashboardPage />} />
        <Route path="demo/:scanId" element={<ProductDashboardPage />} />
        <Route path="ingredients/:scanId/:ingredientIndex" element={<IngredientDetailPage />} />
        <Route path="demo/:scanId/transparency" element={<TransparencyPage />} />
        <Route path="demo/:scanId/details" element={<ProductDetailsPage />} />
        <Route path="compare" element={<ComparePage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="ask" element={<AskPage />} />
        <Route path="verify" element={<TransparencyPage />} />
        <Route path="products/:scanId/transparency" element={<TransparencyPage />} />
        <Route path="products/:scanId/details" element={<ProductDetailsPage />} />
        <Route path="preferences" element={<PreferencesPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
