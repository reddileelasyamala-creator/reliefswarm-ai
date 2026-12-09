/**
 * Creates modular Phase 1 placeholder handlers for domain resources.
 * Replace with Firestore-backed service logic in Phase 2.
 */
export function createDomainPlaceholderController(resourceName) {
  return {
    list(_req, res) {
      res.status(200).json({
        success: true,
        resource: resourceName,
        phase: 1,
        message: `${resourceName} endpoint scaffolded. Data persistence will be enabled in Phase 2.`,
        data: [],
      });
    },

    create(req, res) {
      res.status(202).json({
        success: true,
        resource: resourceName,
        phase: 1,
        message: `${resourceName} payload validated. Autonomous processing starts in Phase 2.`,
        received: req.body,
      });
    },
  };
}
