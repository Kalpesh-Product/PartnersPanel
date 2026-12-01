import { Suspense } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import type { RootState } from "../redux/store";
import { trailFor } from "../lib/breadcrumbTrail";
import { PageSkeleton } from "./ui/Skeleton";

const ProtectedRoute = () => {
  const token = useSelector((state: RootState) => state.auth.token);
  const { pathname } = useLocation();

  if (!token) return <Navigate to="/" replace />;

  return (
    <Suspense
      fallback={<PageSkeleton breadcrumb={trailFor(pathname).map((crumb) => crumb.label)} label="Loading page" />}
    >
      <Outlet />
    </Suspense>
  );
};

export default ProtectedRoute;
