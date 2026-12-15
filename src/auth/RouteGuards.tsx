import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { usePlatform } from '../context/PlatformContext';

export const CustomerGuard: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { customerSession } = usePlatform();
  const location = useLocation();
  if (!customerSession || customerSession.status === 'SUSPENDED') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return children;
};

export const PartnerGuard: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { partnerSessionUserId } = usePlatform();
  const location = useLocation();
  if (!partnerSessionUserId) {
    return <Navigate to="/partner/login" state={{ from: location.pathname }} replace />;
  }
  return children;
};

export const AdminGuard: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { adminAuthenticated } = usePlatform();
  const location = useLocation();
  if (!adminAuthenticated) {
    return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />;
  }
  return children;
};
