# ecom Firestore & Storage Security Specification

## Data Invariants
1. Public catalog listings (`/listings/{listingId}`) are readable by any user on any device (including unauthenticated visitors), while writes require a signed-in user (`request.auth != null`) whose `sellerUid` matches `request.auth.uid`.
2. Private PII (`/users_private/{userId}`) is strictly isolated to the owning user (`request.auth.uid == userId`).
3. Public user cards (`/users_public/{userId}`) contain zero PII (`email`, `phone`, `whatsapp` are forbidden) and are writable only by the owning user.
4. Escrow orders (`/orders/{orderId}`) are readable only by the buyer or seller (`resource.data.buyerUid == request.auth.uid || resource.data.sellerUid == request.auth.uid`), and never expose `deliverySecurityCode`. Terminal `Delivered · Paid` / `RELEASED_TO_SELLER` orders cannot be modified afterward. Sellers can drop items off (`'Dropped at Station'`) with drop-off station + packed/receipt proof photos, while escrow release (`'Delivered · Paid'`) requires buyer confirmation / PIN handover verification.
5. Buyer delivery PIN (`/orders/{orderId}/buyer_pin/{pinDocId}`) is isolated exclusively to the order's `buyerUid` checked against parent `/orders/{orderId}` via `get()` (Master Gate). Sellers cannot read or write it, and for Pay on Delivery orders the PIN stays locked until station balance payment is confirmed.
6. Ownership Records (`/ownership_records/{recordId}`) are readable only by participating `buyerUid` or `sellerUid`, creatable by the verified `buyerUid`, and immutable once recorded.
7. Offers (`/offers/{offerId}`) and order availability requests (`/order_requests/{requestId}`) are readable and writable only by the participating `buyerUid` and `sellerUid`, with financial/identity fields immutable on update.
8. Chat messages (`/messages/{messageId}`) are readable only by `senderUid` or `recipientUid`, creatable only when `senderUid == request.auth.uid` (no impersonation), and immutable except recipient marking `read: true`.
9. Seller reviews (`/reviews/{reviewId}`) are publicly readable when `status == 'published'`, creatable once per buyer (`buyerUid == request.auth.uid`), and immutable.
10. Support tickets (`/support_tickets/{ticketId}`) are strictly private to the ticket creator (`userUid == request.auth.uid`) or admins, routing care copies to `ecomonline2000@gmail.com` server-side.
11. Cloud Storage (`/listings/{userId}/**` and `/orders/{userId}/**`) allows public read across devices for item/proof photos while writes require `request.auth.uid == userId`, <= 15MB, and `image/*` or `video/*` MIME types.
12. All document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars), every string has explicit `.size()` bounds, timestamps match `request.time`, and unknown shadow fields are blocked via `keys().hasOnly(...)`.
13. Customizable storefronts (`/storefronts/{sellerUid}`) are publicly readable for shop branding, custom categories, active promotions, and marketing announcements, while writes are strictly gated to `request.auth.uid == sellerUid` with bounded array/string sizes and no shadow fields.
14. Storefront followers (`/storefronts/{sellerUid}/followers/{followerUid}`) enforce `request.auth.uid == followerUid` on create/delete, verify parent storefront/user existence via `exists()`, and restrict listing/reads to the follower, storefront owner, or verified admins.
