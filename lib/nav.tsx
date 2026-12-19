/**
 * Small navigation API on top of React Router (keeps component code router-agnostic).
 * router.refresh() asks mounted data hooks to reload from the database.
 */
import { forwardRef } from "react";
import { Link as RRLink, useLocation, useNavigate, useSearchParams as rrSearchParams } from "react-router-dom";

type LinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string };
const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link({ href, ...rest }, ref) {
  return <RRLink ref={ref} to={href} {...rest} />;
});
export default Link;
export { Link };

export const usePathname = () => useLocation().pathname;
export const useSearchParams = () => rrSearchParams()[0];

export const REFRESH_EVENT = "data-refresh";
export function useRouter() {
  const navigate = useNavigate();
  return {
    push: (to: string) => navigate(to),
    replace: (to: string) => navigate(to, { replace: true, preventScrollReset: true }),
    refresh: () => window.dispatchEvent(new Event(REFRESH_EVENT)),
  };
}

/** Last page the user was on (path + query), so reopening the site lands there again. Per browser only. */
const LAST_KEY = "lastPath";
export function lastPath(): string | null {
  try { return localStorage.getItem(LAST_KEY); } catch { return null; }
}
export function rememberPath(path: string) {
  try { localStorage.setItem(LAST_KEY, path); } catch { /* storage blocked: just don't remember */ }
}

/**
 * The posts list the user last looked at (its URL holds every filter) and how far it was scrolled,
 * so leaving a post returns to the same spot. Per tab.
 */
const LIST_KEY = "postsList";
type PostsListSpot = { url: string; y?: number };
function readSpot(): PostsListSpot | null {
  try { return JSON.parse(sessionStorage.getItem(LIST_KEY) ?? "null"); } catch { return null; }
}
function writeSpot(v: PostsListSpot | null) {
  try { v ? sessionStorage.setItem(LIST_KEY, JSON.stringify(v)) : sessionStorage.removeItem(LIST_KEY); } catch { /* storage blocked */ }
}
export const savePostsList = (url: string, y?: number) => writeSpot({ url, y });
export const forgetPostsList = () => writeSpot(null);
/** Where "back to all posts" leads for a page. */
export function postsListHref(pageId: string) {
  const base = `/p/${pageId}/posts`;
  const url = readSpot()?.url;
  return url && url.split("?")[0] === base ? url : base;
}
/** Scroll offset to restore if `url` is the list the user left; null otherwise. */
export function postsListScroll(url: string) {
  const s = readSpot();
  return s?.url === url && s.y != null ? s.y : null;
}
