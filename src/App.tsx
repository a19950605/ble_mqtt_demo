import { Navigate, Route, Routes } from 'react-router-dom'
import LiveMonitor from './pages/LiveMonitor'
import DailyReport from './pages/DailyReport'
import CctvLive from './pages/CctvLive'
import CctvWeeklyReport from './pages/CctvWeeklyReport'
import CameraSettings from './pages/CameraSettings'
import Settings from './pages/Settings'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<CctvLive />} />
      <Route path="/ble" element={<LiveMonitor />} />
      <Route path="/report" element={<Navigate to="/ble/report" replace />} />
      <Route path="/ble/report" element={<DailyReport />} />
      <Route path="/cctv" element={<CctvLive />} />
      <Route path="/cctv/report" element={<CctvWeeklyReport />} />
      <Route path="/cctv/settings" element={<CameraSettings />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
