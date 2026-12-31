import { COLLAPSED_DRAWER_WIDTH, DRAWER_WIDTH } from '@netcracker/qubership-apihub-ui-shared/components/NavigationMenu'
import type { Pixel } from '@netcracker/qubership-apihub-ui-shared/utils/types'

/**
 * The least width of a page while the left menu is collapsed. The selectors above a page do not shrink and need 915px.
 * The wider minimum leaves the search field of "Promote Version" about 100px when its counters show three digits.
 */
export const PAGE_MIN_WIDTH: Pixel = 960
export const EXPANDED_MENU_PAGE_MIN_WIDTH: Pixel = PAGE_MIN_WIDTH + DRAWER_WIDTH - COLLAPSED_DRAWER_WIDTH
