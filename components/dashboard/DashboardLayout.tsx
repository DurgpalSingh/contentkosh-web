'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/useAuthStore';
import { useAnnouncementSocketBridge } from '@/lib/hooks/useAnnouncementSocketBridge';
import { AnnouncementBell } from '@/components/dashboard/AnnouncementBell';
import {
  DashboardPageHeaderProvider,
  type DashboardPageHeaderConfig,
} from '@/components/dashboard/DashboardPageHeader';
import { isStudentAttemptFullscreenPath } from '@/lib/tests/testPaths';
import { getNavigationItems } from '@/lib/rbac';
import {
  Menu,
  X,
  User,
  LogOut,
  Building2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import Image from 'next/image';
import { resolveAssetUrl } from '@/lib/assets/assetUrl';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pageHeader, setPageHeader] = useState<DashboardPageHeaderConfig | null>(null);
  const { user, business, logout, permissions, isInitialized } = useAuthStore();

  useAnnouncementSocketBridge(
    Boolean(isInitialized && user && business?.id),
    business?.id,
    user?.id,
  );
  const router = useRouter();
  const pathname = usePathname();
  const displayName = business?.instituteName || 'Contentkosh';

  const hideDashboardChrome = useMemo(() => {
    if (!pathname) return false;
    return isStudentAttemptFullscreenPath(pathname);
  }, [pathname]);

  const logoUrl = useMemo(() => {
    return resolveAssetUrl(business?.logo);
  }, [business?.logo]);

  const userProfileImageUrl = useMemo(() => {
    return resolveAssetUrl(user?.profilePicture);
  }, [user?.profilePicture]);

  // Dynamically rewrite navigation URLs if business slug is present
  const navigation = getNavigationItems(user, permissions).map(item => {
    if (business?.slug && item.href.startsWith('/dashboard')) {
      // Replace /dashboard with /:slug/dashboard
      // Careful: if item.href is exactly /dashboard, replace with /slug/dashboard
      // if item.href is /dashboard/batches, replace with /slug/dashboard/batches
      const newItem = { ...item };
      newItem.href = item.href.replace('/dashboard', `/${business.slug}/dashboard`);
      return newItem;
    }
    return item;
  });
  const handleLogout = async () => {
    const businessSlug =
      business?.slug ?? pathname?.match(/^\/([^/]+)\/dashboard(?:\/|$)/)?.[1];
    const loginPath = businessSlug ? `/${businessSlug}/login` : '/login';
    await logout();
    router.replace(loginPath);
  };

  const isActiveLink = (href: string) => {
    // If slug is present, href will be /slug/dashboard...
    if (href.endsWith('/dashboard') || href === `/${business?.slug}/dashboard`) {
      return pathname === href;
    }
    // For nested routes
    return pathname?.startsWith(href);
  };

  const currentPage = navigation
    .filter((item) => isActiveLink(item.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const routeSegment = pathname?.split('/').filter(Boolean).pop();
  const routeTitle = routeSegment
    ? routeSegment.replace(/[-_]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
    : undefined;

  const BusinessBrand = ({ mobileSidebar = false }: { mobileSidebar?: boolean }) => (
    <div className="flex min-w-0 items-center gap-3">
      <div className={`shrink-0 overflow-hidden rounded-xl border border-blue-100 bg-white ${mobileSidebar ? 'h-9 w-9' : 'h-10 w-10'}`}>
        {logoUrl ? (
          <Image
            width={20}
            height={20}
            src={logoUrl}
            alt={`${displayName} logo`}
            unoptimized
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-blue-100 to-indigo-100">
            <Building2 className={`${mobileSidebar ? 'h-4 w-4' : 'h-5 w-5'} text-blue-600`} />
          </div>
        )}
      </div>

      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-900">{displayName}</p>
      </div>
    </div>
  );

  const SidebarUserSection = ({ mobileSidebar = false }: { mobileSidebar?: boolean }) => (
    <div className={mobileSidebar ? 'border-t border-blue-100 p-4' : 'border-t border-slate-200 p-4 bg-slate-50/50'}>
      <div className={`flex items-center ${mobileSidebar ? '' : 'p-2 rounded-lg hover:bg-white hover:shadow-sm transition-all'} cursor-default`}>
        <div className="flex-shrink-0">
          {userProfileImageUrl ? (
            <Image
              src={userProfileImageUrl}
              alt={`${user?.name || 'User'} profile`}
              width={36}
              height={36}
              unoptimized
              className="h-9 w-9 rounded-full object-cover border border-blue-100"
            />
          ) : (
            <div
              className={`h-9 w-9 rounded-full border border-blue-100 flex items-center justify-center ${
                mobileSidebar ? 'bg-slate-200' : 'bg-blue-50'
              }`}
            >
              <User className={`h-5 w-5 ${mobileSidebar ? 'text-slate-500' : 'text-blue-500'}`} />
            </div>
          )}
        </div>
        <div className="ml-3">
          <p className="text-sm font-medium text-slate-700">{user?.name || 'User'}</p>
          <p className="text-xs text-slate-500">{user?.email}</p>
        </div>
      </div>

      <Button
        variant="ghost"
        className={`w-full justify-start px-3 py-2 text-sm font-medium text-slate-600 hover:bg-white hover:text-red-600 ${
          mobileSidebar ? 'mt-4' : 'mt-3 hover:shadow-sm'
        }`}
        onClick={handleLogout}
      >
        <LogOut className="mr-3 h-5 w-5" />
        Sign out
      </Button>
    </div>
  );

  if (hideDashboardChrome) {
    return <div className="min-h-screen w-full bg-slate-50">{children}</div>;
  }

  return (
    <DashboardPageHeaderProvider setHeader={setPageHeader}>
    <div className="min-h-screen bg-slate-50">
      {/* Mobile sidebar */}
      <div className={`fixed inset-0 z-50 lg:hidden ${sidebarOpen ? 'block' : 'hidden'}`}>
        <div className="fixed inset-0 bg-slate-600 bg-opacity-75" onClick={() => setSidebarOpen(false)} />
        <div className="fixed inset-y-0 left-0 flex w-64 flex-col overflow-y-auto scrollbar-hide bg-blue-50">
          <div className="flex h-16 items-center justify-center px-5 bg-white border-b border-blue-100 shadow-sm z-10 sticky top-0">
            <BusinessBrand mobileSidebar />
            <Button
              variant="ghost"
              size="icon"
              className="text-slate-400 hover:text-slate-600"
              onClick={() => setSidebarOpen(false)}
            >
              <X className="h-6 w-6" />
            </Button>
          </div>

          <nav className="flex-1 space-y-1 px-3 py-4">
            {navigation.map((item) => {
              const active = isActiveLink(item.href);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={`group flex items-center px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${active
                    ? 'bg-blue-100 text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                    }`}
                  onClick={() => setSidebarOpen(false)}
                >
                  <item.icon
                    className={`mr-3 h-5 w-5 ${active ? 'text-blue-600' : 'text-slate-400 group-hover:text-slate-600'
                      }`}
                  />
                  {item.name}
                </Link>
              );
            })}
          </nav>

          <SidebarUserSection mobileSidebar />
        </div>
      </div>

      {/* Desktop sidebar */}
      <div className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <div className="flex flex-col flex-grow overflow-y-auto scrollbar-hide bg-blue-50 border-r border-blue-100">
          <div className="flex h-16 items-center justify-between px-4 border-b border-blue-100 bg-white sticky top-0 z-10">
            <BusinessBrand />
          </div>

          <nav className="flex-1 space-y-1 px-3 py-6">
            {navigation.map((item) => {
              const active = isActiveLink(item.href);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={`group flex items-center px-3 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 ${active
                    ? 'bg-blue-100 text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-sm'
                    }`}
                >
                  <item.icon
                    className={`mr-3 h-5 w-5 ${active ? 'text-blue-600' : 'text-slate-400 group-hover:text-slate-600'
                      }`}
                  />
                  {item.name}
                </Link>
              );
            })}
          </nav>

          <SidebarUserSection />
        </div>
      </div>

      {/* Main content */}
      <div className="lg:pl-64 flex flex-col min-h-screen">
        {/* Top bar */}
        <div className="sticky top-0 z-40 flex min-h-16 shrink-0 items-center justify-between gap-x-3 border-b border-slate-200/80 bg-white/95 px-4 shadow-sm backdrop-blur sm:gap-x-6 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-x-3 sm:gap-x-4">
            <Button
              variant="ghost"
              size="icon"
              className="-m-2.5 p-2.5 text-slate-700 lg:hidden"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-6 w-6" />
            </Button>
            <div className="min-w-0 py-2">
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
                {pageHeader?.title ?? currentPage?.name ?? routeTitle ?? displayName}
              </h1>
              {pageHeader?.description ? (
                <p className="hidden truncate text-xs text-slate-500 sm:block">
                  {pageHeader.description}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3 lg:gap-4">
            {pageHeader?.action ? (
              <Button
                size="sm"
                onClick={pageHeader.action.onClick}
                disabled={pageHeader.action.disabled}
                className="rounded-lg bg-blue-600 px-3 shadow-sm hover:bg-blue-700 sm:px-4"
              >
                {pageHeader.action.icon ? (
                  <pageHeader.action.icon className="mr-1.5 h-4 w-4 sm:mr-2" />
                ) : null}
                <span>{pageHeader.action.label}</span>
              </Button>
            ) : null}
            {business?.slug ? <AnnouncementBell businessSlug={business.slug} /> : null}
          </div>
        </div>

        {/* Page content */}
        <main className="flex flex-1 flex-col bg-slate-50/60 py-6">
          <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col px-4 sm:px-6 lg:px-8">
            {children}
          </div>
        </main>
      </div>
    </div>
    </DashboardPageHeaderProvider>
  );
}
