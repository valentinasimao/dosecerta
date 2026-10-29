import { createRootRoute, Outlet } from '@tanstack/react-router'

// Page <head> (title, description, fonts) lives in index.html — this is a client-side app.
export const Route = createRootRoute({
  component: () => <Outlet />,
})
