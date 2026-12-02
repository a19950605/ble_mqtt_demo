import { Navigate, Route, Routes } from 'react-router-dom'
import LiveMonitor from './pages/LiveMonitor'
import DailyReport from './pages/DailyReport'
import Settings from './pages/Settings'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LiveMonitor />} />
      <Route path="/report" element={<Navigate to="/ble/report" replace />} />
      <Route path="/ble/report" element={<DailyReport />} />
      <Route path="/cctv" element={<Navigate to="/" replace />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
