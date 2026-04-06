import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Layout } from './components/Layout'
import PortfolioDashboard from './pages/PortfolioDashboard'
import LPReports from './pages/LPReports'
import InvestorCRM from './pages/InvestorCRM'
import DealFlow from './pages/DealFlow'
import ResearchVault from './pages/ResearchVault'
import AltData from './pages/AltData'
import CalendarTasks from './pages/CalendarTasks'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<PortfolioDashboard />} />
          <Route path="/reports" element={<LPReports />} />
          <Route path="/crm" element={<InvestorCRM />} />
          <Route path="/deals" element={<DealFlow />} />
          <Route path="/vault" element={<ResearchVault />} />
          <Route path="/alt-data" element={<AltData />} />
          <Route path="/calendar" element={<CalendarTasks />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
