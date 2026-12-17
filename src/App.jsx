import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import Layout from './components/Layout.jsx';
import { BrandMark } from './components/brand.jsx';
import Login from './pages/Login.jsx';

const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const MyPortal = lazy(() => import('./pages/MyPortal.jsx'));
const Employees = lazy(() => import('./pages/Employees.jsx'));
const EmployeeProfile = lazy(() => import('./pages/EmployeeProfile.jsx'));
const Attendance = lazy(() => import('./pages/Attendance.jsx'));
const Overtime = lazy(() => import('./pages/Overtime.jsx'));
const LeavePage = lazy(() => import('./pages/Leave.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const MySettings = lazy(() => import('./pages/MySettings.jsx'));
const Payroll = lazy(() => import('./pages/Payroll.jsx'));
const PayrollPeriod = lazy(() => import('./pages/PayrollPeriod.jsx'));
const Payslip = lazy(() => import('./pages/Payslip.jsx'));
const PayrollKhqr = lazy(() => import('./pages/PayrollKhqr.jsx'));
const RecycleBin = lazy(() => import('./pages/RecycleBin.jsx'));
const Features = lazy(() => import('./pages/Features.jsx'));
const CrewSpend = lazy(() => import('./pages/CrewSpend.jsx'));
const VerifyDoc = lazy(() => import('./pages/VerifyDoc.jsx'));
const RegistrationLetter = lazy(() => import('./pages/RegistrationLetter.jsx'));
const Loans = lazy(() => import('./pages/Loans.jsx'));
const Equipment = lazy(() => import('./pages/Equipment.jsx'));
const EquipmentDetail = lazy(() => import('./pages/EquipmentDetail.jsx'));
const Drivers = lazy(() => import('./pages/Drivers.jsx'));
const Documents = lazy(() => import('./pages/Documents.jsx'));
const Crews = lazy(() => import('./pages/Crews.jsx'));
const MyCrew = lazy(() => import('./pages/MyCrew.jsx'));
const CrewPayoutPrint = lazy(() => import('./pages/CrewPayoutPrint.jsx'));
const WorkOrders = lazy(() => import('./pages/WorkOrders.jsx'));
const Safety = lazy(() => import('./pages/Safety.jsx'));
const Announcements = lazy(() => import('./pages/Announcements.jsx'));
const FuelPage = lazy(() => import('./pages/Fuel.jsx'));
const CustomersPage = lazy(() => import('./pages/Customers.jsx'));
const Maintenance = lazy(() => import('./pages/Maintenance.jsx'));
const Projects = lazy(() => import('./pages/Projects.jsx'));
const ProjectDetail = lazy(() => import('./pages/ProjectDetail.jsx'));
const SiteMap = lazy(() => import('./pages/SiteMap.jsx'));
const Expenses = lazy(() => import('./pages/Expenses.jsx'));
const Income = lazy(() => import('./pages/Income.jsx'));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const QrScanner = lazy(() => import('./pages/QrScanner.jsx'));
const UsersPage = lazy(() => import('./pages/Users.jsx'));
const SettingsPage = lazy(() => import('./pages/Settings.jsx'));
const AuditLogs = lazy(() => import('./pages/AuditLogs.jsx'));
const VerifyPayslip = lazy(() => import('./pages/VerifyPayslip.jsx'));
const VerifyCard = lazy(() => import('./pages/VerifyCard.jsx'));
const SiteQr = lazy(() => import('./pages/SiteQr.jsx'));
const Apply = lazy(() => import('./pages/Apply.jsx'));
const ApplyTrack = lazy(() => import('./pages/ApplyTrack.jsx'));
const Applications = lazy(() => import('./pages/Applications.jsx'));
// Customer portal (CUSTOMER role only): its own top-bar / bottom-bar layout and pages.
const CustomerLayout = lazy(() => import('./components/CustomerLayout.jsx'));
const Showcase = lazy(() => import('./pages/customer/Showcase.jsx'));
const CustomerServices = lazy(() => import('./pages/customer/Services.jsx'));
const CustomerInbox = lazy(() => import('./pages/customer/Inbox.jsx'));
const CustomerProjects = lazy(() => import('./pages/customer/Projects.jsx'));
const CustomerAbout = lazy(() => import('./pages/customer/About.jsx'));
const CustomerContact = lazy(() => import('./pages/customer/Contact.jsx'));
const CustomerAccount = lazy(() => import('./pages/customer/Account.jsx'));
const CustomerQuote = lazy(() => import('./pages/customer/Quote.jsx'));
const CustomerFavorites = lazy(() => import('./pages/customer/Favorites.jsx'));
const CustomerNews = lazy(() => import('./pages/customer/News.jsx'));
const PortalAdmin = lazy(() => import('./pages/PortalAdmin.jsx'));

function Splash() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="flex flex-col items-center gap-3">
        <BrandMark className="h-16 w-auto animate-float" />
        <div className="road-stripe h-1 w-32 rounded-full" />
      </div>
    </div>
  );
}

function Guard({ module, children }) {
  const { can } = useAuth();
  if (module && !can(module)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { loading, user, can } = useAuth();
  if (loading) return <Splash />;
  return (
    <Suspense fallback={<Splash />}>
      <Routes>
        <Route path="/verify/:token" element={<VerifyPayslip />} />
        <Route path="/verify-card/:token" element={<VerifyCard />} />
        <Route path="/verify-doc" element={<VerifyDoc />} />
        <Route path="/apply" element={<Apply />} />
        <Route path="/apply/track/:code" element={<ApplyTrack />} />
        {!user ? (
          <Route path="*" element={<Login />} />
        ) : user.role === 'CUSTOMER' ? (
          <Route element={<CustomerLayout />}>
            <Route index element={<Navigate to="/home" replace />} />
            <Route path="home" element={<Showcase />} />
            <Route path="projects" element={<CustomerProjects />} />
            <Route path="services" element={<CustomerServices />} />
            <Route path="news" element={<CustomerNews />} />
            <Route path="inbox" element={<CustomerInbox />} />
            <Route path="inbox/:id" element={<CustomerInbox />} />
            <Route path="about" element={<CustomerAbout />} />
            <Route path="contact" element={<CustomerContact />} />
            <Route path="quote" element={<CustomerQuote />} />
            <Route path="favorites" element={<CustomerFavorites />} />
            <Route path="account" element={<CustomerAccount />} />
            <Route path="*" element={<Navigate to="/home" replace />} />
          </Route>
        ) : (
          <>
            <Route path="/site-qr/:projectId" element={<Guard module="attendance"><SiteQr /></Guard>} />
            <Route element={<Layout />}>
              <Route index element={can('dashboard') ? <Dashboard /> : <Navigate to={user.employeeId ? '/my' : '/qr'} replace />} />
              <Route path="my" element={<MyPortal />} />
              <Route path="profile" element={<Profile />} />
              <Route path="preferences" element={<MySettings />} />
              <Route path="employees" element={<Guard module="employees"><Employees /></Guard>} />
              <Route path="employees/:id" element={<Guard module="employees"><EmployeeProfile /></Guard>} />
              <Route path="employees/:id/letter" element={<Guard module="employees"><RegistrationLetter /></Guard>} />
              <Route path="my/letter" element={<RegistrationLetter self />} />
              <Route path="applications" element={<Guard module="employees"><Applications /></Guard>} />
              <Route path="attendance" element={<Guard module="attendance"><Attendance /></Guard>} />
              <Route path="overtime" element={<Guard module="overtime"><Overtime /></Guard>} />
              <Route path="leave" element={<Guard module="leave"><LeavePage /></Guard>} />
              <Route path="payroll" element={<Guard module="payroll"><Payroll /></Guard>} />
              <Route path="payroll/:id" element={<Guard module="payroll"><PayrollPeriod /></Guard>} />
              <Route path="recycle-bin" element={<RecycleBin />} />
              <Route path="features" element={<Features />} />
              <Route path="crew-spend" element={<CrewSpend />} />
              <Route path="payroll/:id/khqr" element={<Guard module="payroll"><PayrollKhqr /></Guard>} />
              <Route path="payslip/:id" element={<Payslip />} />
              <Route path="loans" element={<Guard module="loans"><Loans /></Guard>} />
              <Route path="equipment" element={<Guard module="vehicles"><Equipment /></Guard>} />
              <Route path="equipment/:id" element={<Guard module="vehicles"><EquipmentDetail /></Guard>} />
              <Route path="drivers" element={<Guard module="vehicles"><Drivers /></Guard>} />
              <Route path="documents" element={<Documents />} />
              <Route path="crews" element={<Crews />} />
              <Route path="crews/:id" element={<Crews />} />
              <Route path="crew" element={<MyCrew />} />
              <Route path="crews/payouts/:pid/print" element={<CrewPayoutPrint />} />
              <Route path="work-orders" element={<WorkOrders />} />
              <Route path="safety" element={<Safety />} />
              <Route path="announcements" element={<Announcements />} />
              <Route path="portal" element={<Guard module="portal"><PortalAdmin /></Guard>} />
              <Route path="fuel" element={<Guard module="fuel"><FuelPage /></Guard>} />
              <Route path="customers" element={<Guard module="customers"><CustomersPage /></Guard>} />
              <Route path="maintenance" element={<Guard module="maintenance"><Maintenance /></Guard>} />
              <Route path="projects" element={<Guard module="projects"><Projects /></Guard>} />
              <Route path="projects/:id" element={<Guard module="projects"><ProjectDetail /></Guard>} />
              <Route path="map" element={<Guard module="projects"><SiteMap /></Guard>} />
              <Route path="expenses" element={<Guard module="expenses"><Expenses /></Guard>} />
              <Route path="income" element={<Guard module="income"><Income /></Guard>} />
              <Route path="reports" element={<Guard module="reports"><Reports /></Guard>} />
              {/* Scanning lives where documents are stored: employee registration and the document vault. */}
              <Route path="scanner" element={<Navigate to="/documents" replace />} />
              <Route path="qr" element={<QrScanner />} />
              <Route path="users" element={<Guard module="users"><UsersPage /></Guard>} />
              <Route path="settings" element={<Guard module="settings"><SettingsPage /></Guard>} />
              <Route path="audit" element={<Guard module="audit"><AuditLogs /></Guard>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </>
        )}
      </Routes>
    </Suspense>
  );
}
