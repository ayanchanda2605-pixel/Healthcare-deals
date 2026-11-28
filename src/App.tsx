import { Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import Home from './pages/Home'
import Transactions from './pages/Transactions'
import TransactionDetail from './pages/TransactionDetail'
import Companies from './pages/Companies'
import CompanyProfile from './pages/CompanyProfile'
import Investors from './pages/Investors'
import Analytics from './pages/Analytics'
import Reports from './pages/Reports'
import Methodology from './pages/Methodology'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="transactions" element={<Transactions />} />
        <Route path="transactions/:id" element={<TransactionDetail />} />
        <Route path="companies" element={<Companies />} />
        <Route path="companies/:slug" element={<CompanyProfile />} />
        <Route path="investors" element={<Investors />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="reports" element={<Reports />} />
        <Route path="methodology" element={<Methodology />} />
        <Route path="*" element={<div className="py-20 text-center text-slate-500">Page not found.</div>} />
      </Route>
    </Routes>
  )
}
