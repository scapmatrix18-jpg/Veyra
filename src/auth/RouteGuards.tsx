import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { usePlatform } from '../context/PlatformContext';

const SessionLoadingGate: React.FC = () => (
  <div className="min-h-[45vh] flex items-center justify-center">
    <div className="rounded-full verya-glass px-5 py-2.5 text-xs font-bold text-[#FFB3D1]">
      Restoring verified session...
    </div>
  </div>
);

export const CustomerGuard: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { authHydrating, customerSession } = usePlatform();
  const location = useLocation();
  if (authHydrating) return <SessionLoadingGate />;
  if (!customerSession || customerSession.status === 'SUSPENDED') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return children;
};

export const PartnerGuard: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { authHydrating, partnerSessionUserId } = usePlatform();
  const location = useLocation();
  if (authHydrating) return <SessionLoadingGate />;
  if (!partnerSessionUserId) {
    return <Navigate to="/partner/login" state={{ from: location.pathname }} replace />;
  }
  return children;
};

export const AdminGuard: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { authHydrating, adminAuthenticated } = usePlatform();
  const location = useLocation();
  if (authHydrating) return <SessionLoadingGate />;
  if (!adminAuthenticated) {
    return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />;
  }
  return children;
};
