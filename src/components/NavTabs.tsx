import { NavLink } from 'react-router-dom'

const linkClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : undefined)

export default function NavTabs() {
  return (
    <nav className="nav-shell" aria-label="頁面切換">
      <div className="nav-group">
        <span className="nav-group-label">CCTV 人流</span>
        <div className="nav-tabs">
          <NavLink to="/" end className={linkClass}>
            即時數據
          </NavLink>
          <NavLink to="/cctv/report" className={linkClass}>
            週報分析
          </NavLink>
          <NavLink to="/cctv/settings" className={linkClass}>
            鏡頭設定
          </NavLink>
        </div>
      </div>
    </nav>
  )
}
