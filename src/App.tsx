import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PlatformProvider, usePlatform } from './context/PlatformContext';
import { AmbientVibeProvider } from './context/AmbientVibeContext';
import { AmbientVibeCanvas } from './components/ambient/AmbientVibeCanvas';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ResetPasswordPage } from './components/auth/PasswordRecovery';
import { AdminGuard, CustomerGuard, PartnerGuard } from './auth/RouteGuards';
import { CustomerLayout } from './layouts/CustomerLayout';
import { PartnerLayout } from './layouts/PartnerLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { CustomerHomePage } from './environments/customer/CustomerHomePage';
import { CustomerExplorePage } from './environments/customer/CustomerExplorePage';
import { CompanionProfilePage } from './environments/customer/CompanionProfilePage';
import { BookingFlowPage } from './environments/customer/BookingFlowPage';
import { CustomerCheckoutPage } from './environments/customer/CustomerCheckoutPage';
import { CustomerBookingsPage } from './environments/customer/CustomerBookingsPage';
import { CustomerAuthPages } from './environments/customer/CustomerAuthPages';
import { CustomerAccountPage } from './environments/customer/CustomerAccountPage';
import { CustomerSupportPage } from './environments/customer/CustomerSupportPage';
import { CustomerRankingsPage } from './environments/customer/CustomerRankingsPage';
import { PartnerAuthPages } from './environments/partner/PartnerAuthPages';
import {
  PartnerAvailabilityPage,
  PartnerDashboardPage,
  PartnerEarningsPage,
  PartnerPricingProfilePage,
  PartnerRequestsPage,
  PartnerSettingsPage,
} from './environments/partner/PartnerWorkspacePages';
import {
  AdminAccountLinksAuditPage,
  AdminCitiesVenuesPage,
  AdminConfigPage,
  AdminDashboardPage,
  AdminLoginPage,
  AdminPartnersCustomersPage,
  AdminPaymentsDisputesPage,
  AdminVerificationsPage,
} from './environments/admin/AdminPages';

const AppRoutesShell: React.FC = () => {
  const { toast } = usePlatform();

  return (
    <div className="ambient-vibe-app min-h-screen text-[#F8FAFC] relative selection:bg-[#FF7EB6] selection:text-[#09070D]">
      <AmbientVibeCanvas enabled />

      <div className="relative z-10">
        <ErrorBoundary>
          <Routes>
            {/* ENVIRONMENT 1: CUSTOMER PLATFORM (/) */}
          <Route element={<CustomerLayout />}>
            <Route path="/" element={<CustomerHomePage />} />
            <Route path="/explore" element={<CustomerExplorePage />} />
            <Route path="/companions/:slug" element={<CompanionProfilePage />} />
            <Route path="/rankings" element={<CustomerRankingsPage />} />
            <Route path="/login" element={<CustomerAuthPages />} />
            <Route path="/reset-password" element={<ResetPasswordPage portal="customer" />} />
            <Route path="/register" element={<CustomerAuthPages />} />
            <Route path="/support" element={<CustomerSupportPage />} />
            <Route
              path="/book/:slug"
              element={
                <CustomerGuard>
                  <BookingFlowPage />
                </CustomerGuard>
              }
            />
            <Route
              path="/checkout/:bookingId"
              element={
                <CustomerGuard>
                  <CustomerCheckoutPage />
                </CustomerGuard>
              }
            />
            <Route
              path="/bookings"
              element={
                <CustomerGuard>
                  <CustomerBookingsPage />
                </CustomerGuard>
              }
            />
            <Route
              path="/bookings/:id"
              element={
                <CustomerGuard>
                  <CustomerBookingsPage />
                </CustomerGuard>
              }
            />
            <Route
              path="/reviews"
              element={
                <CustomerGuard>
                  <CustomerBookingsPage />
                </CustomerGuard>
              }
            />
            <Route
              path="/account"
              element={
                <CustomerGuard>
                  <CustomerAccountPage />
                </CustomerGuard>
              }
            />
          </Route>

          {/* ENVIRONMENT 2: PARTNER / COMPANION PORTAL (/partner/*) */}
          <Route path="/partner" element={<PartnerLayout />}>
            <Route index element={<Navigate to="/partner/dashboard" replace />} />
            <Route path="login" element={<PartnerAuthPages />} />
            <Route path="reset-password" element={<ResetPasswordPage portal="partner" />} />
            <Route path="register" element={<PartnerAuthPages />} />
            <Route
              path="dashboard"
              element={
                <PartnerGuard>
                  <PartnerDashboardPage />
                </PartnerGuard>
              }
            />
            <Route
              path="verification"
              element={
                <PartnerGuard>
                  <PartnerDashboardPage />
                </PartnerGuard>
              }
            />
            <Route
              path="requests"
              element={
                <PartnerGuard>
                  <PartnerRequestsPage />
                </PartnerGuard>
              }
            />
            <Route
              path="availability"
              element={
                <PartnerGuard>
                  <PartnerAvailabilityPage />
                </PartnerGuard>
              }
            />
            <Route
              path="profile"
              element={
                <PartnerGuard>
                  <PartnerPricingProfilePage />
                </PartnerGuard>
              }
            />
            <Route
              path="photos"
              element={
                <PartnerGuard>
                  <PartnerPricingProfilePage />
                </PartnerGuard>
              }
            />
            <Route
              path="pricing"
              element={
                <PartnerGuard>
                  <PartnerPricingProfilePage />
                </PartnerGuard>
              }
            />
            <Route
              path="earnings"
              element={
                <PartnerGuard>
                  <PartnerEarningsPage />
                </PartnerGuard>
              }
            />
            <Route
              path="payouts"
              element={
                <PartnerGuard>
                  <PartnerEarningsPage />
                </PartnerGuard>
              }
            />
            <Route
              path="performance"
              element={
                <PartnerGuard>
                  <PartnerSettingsPage />
                </PartnerGuard>
              }
            />
            <Route
              path="settings"
              element={
                <PartnerGuard>
                  <PartnerSettingsPage />
                </PartnerGuard>
              }
            />
          </Route>

          {/* ENVIRONMENT 3: ADMIN CONTROL CENTER (/admin/*) */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="login" element={<AdminLoginPage />} />
            <Route path="reset-password" element={<ResetPasswordPage portal="admin" />} />
            <Route
              path="dashboard"
              element={
                <AdminGuard>
                  <AdminDashboardPage />
                </AdminGuard>
              }
            />
            <Route
              path="verifications"
              element={
                <AdminGuard>
                  <AdminVerificationsPage />
                </AdminGuard>
              }
            />
            <Route
              path="partners"
              element={
                <AdminGuard>
                  <AdminPartnersCustomersPage />
                </AdminGuard>
              }
            />
            <Route
              path="customers"
              element={
                <AdminGuard>
                  <AdminPartnersCustomersPage />
                </AdminGuard>
              }
            />
            <Route
              path="cities"
              element={
                <AdminGuard>
                  <AdminCitiesVenuesPage />
                </AdminGuard>
              }
            />
            <Route
              path="categories"
              element={
                <AdminGuard>
                  <AdminCitiesVenuesPage />
                </AdminGuard>
              }
            />
            <Route
              path="bookings"
              element={
                <AdminGuard>
                  <AdminPaymentsDisputesPage />
                </AdminGuard>
              }
            />
            <Route
              path="payments"
              element={
                <AdminGuard>
                  <AdminPaymentsDisputesPage />
                </AdminGuard>
              }
            />
            <Route
              path="refunds"
              element={
                <AdminGuard>
                  <AdminPaymentsDisputesPage />
                </AdminGuard>
              }
            />
            <Route
              path="disputes"
              element={
                <AdminGuard>
                  <AdminPaymentsDisputesPage />
                </AdminGuard>
              }
            />
            <Route
              path="analytics"
              element={
                <AdminGuard>
                  <AdminDashboardPage />
                </AdminGuard>
              }
            />
            <Route
              path="rankings"
              element={
                <AdminGuard>
                  <AdminConfigPage />
                </AdminGuard>
              }
            />
            <Route
              path="pricing"
              element={
                <AdminGuard>
                  <AdminConfigPage />
                </AdminGuard>
              }
            />
            <Route
              path="account-links"
              element={
                <AdminGuard>
                  <AdminAccountLinksAuditPage />
                </AdminGuard>
              }
            />
            <Route
              path="roles"
              element={
                <AdminGuard>
                  <AdminAccountLinksAuditPage />
                </AdminGuard>
              }
            />
            <Route
              path="config"
              element={
                <AdminGuard>
                  <AdminConfigPage />
                </AdminGuard>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ErrorBoundary>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2.5 rounded-full backdrop-blur-2xl border shadow-2xl text-xs font-bold flex items-center gap-2 ${
            toast.type === 'error'
              ? 'bg-red-950/90 border-red-400/40 text-red-100'
              : toast.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-400/40 text-emerald-100'
              : 'bg-[#14101B]/95 border-[#FF7EB6]/40 text-pink-100'
          }`}
        >
          <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-black/40">
            {toast.code}
          </span>
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <PlatformProvider>
      <AmbientVibeProvider>
        <AppRoutesShell />
      </AmbientVibeProvider>
    </PlatformProvider>
  );
}
