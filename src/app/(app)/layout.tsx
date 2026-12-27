import { AppSidebar } from "@/components/layout/AppSidebar";

export default function AppShellLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      <AppSidebar />
      {children}
    </>
  );
}
