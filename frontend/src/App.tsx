import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from './lib/auth';
import { Login } from './pages/Login';
import { ShopLayout } from './layout/ShopLayout';
import { CustomerLayout } from './layout/CustomerLayout';
import { Dashboard } from './pages/shopkeeper/Dashboard';
import { Products } from './pages/shopkeeper/Products';
import { Purchases } from './pages/shopkeeper/Purchases';
import { Sales } from './pages/shopkeeper/Sales';
import { Expenses } from './pages/shopkeeper/Expenses';
import { Orders } from './pages/shopkeeper/Orders';
import { Settings } from './pages/shopkeeper/Settings';
import { CustomerStore } from './pages/customer/Store';
import { CustomerOrders } from './pages/customer/Orders';

function RequireRole({ role, children }: { role: 'shopkeeper' | 'customer'; children: ReactNode }) {
  const { session } = useAuth();
  const location = useLocation();
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (session.role !== role) {
    return <Navigate to={session.role === 'shopkeeper' ? '/shopkeeper/dashboard' : '/customer/store'} replace />;
  }
  return <>{children}</>;
}

function HomeRedirect() {
  const { session } = useAuth();
  if (!session) return <Navigate to="/login" replace />;
  return <Navigate to={session.role === 'shopkeeper' ? '/shopkeeper/dashboard' : '/customer/store'} replace />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<HomeRedirect />} />
      <Route
        path="/shopkeeper"
        element={
          <RequireRole role="shopkeeper">
            <ShopLayout />
          </RequireRole>
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="stock" element={<Navigate to="products" replace />} />
        <Route path="products" element={<Products />} />
        <Route path="purchases" element={<Purchases />} />
        <Route path="sales" element={<Sales />} />
        <Route path="expenses" element={<Expenses />} />
        <Route path="orders" element={<Orders />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route
        path="/customer"
        element={
          <RequireRole role="customer">
            <CustomerLayout />
          </RequireRole>
        }
      >
        <Route index element={<Navigate to="store" replace />} />
        <Route path="store" element={<CustomerStore />} />
        <Route path="orders" element={<CustomerOrders />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
