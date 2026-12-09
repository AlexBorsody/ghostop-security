// All names, versions, counts and observations in this file are fictional.
// Finding IDs are stable across renders. Each business has independent workflow state.
export const views = [
  ["Overview", "Overview"], ["Patches", "Software & patches"],
  ["Configuration", "Vulnerabilities"], ["Identity", "Identity & access"],
  ["Payments", "Payment fraud"], ["Awareness", "Phishing training"],
  ["Compliance", "Readiness"], ["AI", "AI governance"], ["Remediation", "Remediation"]
];

function finding(id, title, platform, priority, area, owner, action, verification) {
  return { id, title, platform, priority, area, owner, action, verification };
}

export const samples = {
  store: {
    name: "Harbor Retail",
    context: "An online retailer with a WordPress catalog and a Shopify store. A recent spike in declined checkout attempts needs review.",
    inventory: [
      ["Catalog plugin", "WordPress", "4.1 → 4.3", "Update due"],
      ["Order connector", "WooCommerce", "2.8 → 2.8", "Current"],
      ["Office laptops", "Endpoint fleet", "Build 24 → 24", "Current"]
    ],
    identity: [["Store administrators", "5 accounts", "4 enrolled in MFA"], ["Bookkeeping integration", "1 service account", "Owner assigned"]],
    payments: [["Authorize.net", "46 small authorizations", "18 declined in a 10-minute window"], ["Shopify checkout", "2 alert rules", "No recipient for decline spikes"]],
    awareness: [["Quarterly exercise", "18 of 24 reported", "3 clicked the sample link"], ["Follow-up training", "20 of 24 complete", "4 reminders due"]],
    readiness: [["PCI DSS", "Payment-flow diagram", "Owner review due"], ["Cyber insurance", "Restore-test record", "Evidence requested"]],
    ai: [["Support assistant", "Customer order notes", "Review retention with support lead"], ["Copy assistant", "Public product descriptions", "Approved use"]],
    findings: [
      finding("plugin","Plugin update overdue","WordPress","High","Patches","Web lead","Back up the catalog, test the patch on staging and verify checkout before release.","Record the installed version and the result of a test checkout on the approved release."),
      finding("cards","Card-testing indicators in sample transactions","Authorize.net","High","Payments","Finance lead","Review the decline burst with the gateway and verify fraud-alert routing.","Keep the gateway review decision and evidence that a test alert reached the person handling declines."),
      finding("alerts","Fraud alerts not configured","Shopify","High","Payments","Store manager","Assign a recipient and test receipt of a sample alert.","Send a harmless test alert and record the recipient’s acknowledgment and escalation contact."),
      finding("mfa","Admin MFA not enforced","Google Workspace","High","Identity","IT lead","Review the administrator list and verify MFA enrollment.","Compare a fresh privileged-user list with the MFA policy and record any approved exception."),
      finding("restore","Backup restore not verified","Hosting","Medium","Configuration","Web lead","Document a successful restore of a test copy of the catalog.","Have the catalog owner open an isolated restored copy and confirm the expected version."),
      finding("training","Training overdue","Staff","Medium","Awareness","Office manager","Schedule the outstanding training and record completion.","Reconcile completion records against the staff roster and record an owner for any exception."),
      finding("evidence","Payment-flow diagram needs review","PCI DSS","Medium","Compliance","Finance lead","Confirm provider responsibilities and date the revised diagram.","Get dated approval of the revised diagram from the person responsible for the payment flow."),
      finding("retention","AI retention settings undocumented","Support assistant","Medium","AI","Support lead","Record the approved input types and retention settings.","Have the support lead confirm the configured retention period and allowed inputs against the approved record.")
    ]
  },
  clinic: {
    name: "Bay Imaging",
    context: "An outpatient imaging practice relies on vendor access and uninterrupted scheduling. Its director needs evidence that records and imaging workflows can be recovered.",
    inventory: [
      ["Scheduling workstations", "Clinical endpoints", "Build 11 → 12", "Update due"],
      ["Imaging viewer", "PACS", "7.2 → 7.2", "Vendor baseline"],
      ["Scheduling connector", "RIS / EHR", "3.1 → 3.1", "Current"]
    ],
    identity: [["Clinical administrators", "6 accounts", "4 enrolled in MFA"], ["Remote vendor access", "2 accounts", "1 review overdue"]],
    payments: [["Patient billing", "Hosted payment link", "Provider-managed"], ["Sample day", "21 approved payments", "No small-charge cluster"]],
    awareness: [["Quarterly exercise", "26 of 32 reported", "2 clicked the sample link"], ["Follow-up training", "28 of 32 complete", "4 reminders due"]],
    readiness: [["HIPAA", "Vendor access review", "Owner sign-off due"], ["Cyber insurance", "Restore-test record", "Evidence requested"]],
    ai: [["Dictation pilot", "Synthetic notes only", "Clinical review required"], ["General chat tools", "Patient information", "Use restricted"]],
    findings: [
      finding("patch","Unpatched workstation software","Endpoints","High","Patches","Clinical IT","Coordinate a maintenance window and validate the clinical workflow after patching.","Capture the installed version and a signed-off check of the workstation using a synthetic scheduling task."),
      finding("remote","Remote access policy needs review","Clinical IT","High","Configuration","Vendor liaison","Review named vendor accounts and expiration dates.","Match a fresh list of vendor accounts to the manager’s access decisions, including the expiry or next review date."),
      finding("mfa","Privileged MFA gap","Microsoft 365","High","Identity","IT lead","Verify administrator enrollment and retain the access review.","Reconcile current privileged roles with the MFA enforcement report and review any exclusions."),
      finding("restore","Backup restore evidence missing","Backup service","High","Compliance","Practice manager","Arrange a vendor-supported recovery exercise and retain its results.","Record the recovery point and elapsed time, and have the practice manager open the restored test file."),
      finding("training","Security training overdue","Staff","Medium","Awareness","Practice manager","Schedule remaining staff and record completion.","Compare the training completion list with the current staff roster and follow up on outstanding names."),
      finding("vendor","Vendor risk review pending","PACS / RIS","Medium","Compliance","Vendor liaison","Confirm contacts, access scope and review dates with the vendors.","Have the liaison and vendor confirm the named support contact, approved scope and next review."),
      finding("ai","Approval missing for dictation pilot","AI dictation","Medium","AI","Clinical lead","Document approval and permitted data before any clinical use.","Have the clinical lead sign off on the permitted inputs and verify the pilot uses synthetic notes.")
    ]
  },
  agency: {
    name: "Coastal Studio",
    context: "A digital studio maintains multiple client sites. Its owner wants to reduce access risk and make sure sites can be restored after a bad update.",
    inventory: [
      ["Forms plugin", "WordPress", "5.0 → 5.2", "Update due"],
      ["Portfolio theme", "WordPress", "2.0 → supported line", "Replacement due"],
      ["Content module", "Drupal", "3.6 → 3.6", "Current"]
    ],
    identity: [["Site administrators", "8 accounts", "6 enrolled in MFA"], ["Contractor accounts", "3 accounts", "Quarterly review due"]],
    payments: [["Stripe invoicing", "35 invoice payments", "Hosted provider"], ["Sample day", "1 declined payment", "No small-charge cluster"]],
    awareness: [["Quarterly exercise", "8 of 11 reported", "1 clicked the sample link"], ["Follow-up training", "9 of 11 complete", "2 reminders due"]],
    readiness: [["SOC 2 preparation", "Access review evidence", "Owner sign-off due"], ["Cyber insurance", "Client-site restore test", "Not documented"]],
    ai: [["Code assistant", "Client project context", "Connector permissions under review"], ["Writing assistant", "Public draft copy", "Approved use"]],
    findings: [
      finding("plugins","Plugin updates overdue","WordPress","High","Patches","Site lead","Test the forms plugin update and verify sample submissions.","Confirm the deployed plugin version and that a harmless test submission reached its intended destination."),
      finding("theme","Unsupported theme version","WordPress","High","Patches","Site lead","Move the site to a supported theme and check core pages.","Record the replacement theme version and check the pages the client uses to collect inquiries."),
      finding("mfa","Admin MFA not enforced","WordPress","High","Identity","Studio owner","Review client administrator access and verify MFA enrollment.","Match current WordPress administrator accounts with the approved list and verify MFA enforcement."),
      finding("restore","Backup restore not verified","Hosting","Medium","Configuration","Site lead","Restore a sample site into an isolated workspace and document the result.","Ask the site owner to open the restored test copy and record its version and recovery time."),
      finding("email","Email authentication incomplete","Google Workspace","Medium","Configuration","IT lead","Review mail authentication configuration with the domain owner.","Check a benign test message with the mail administrator and retain its authentication results."),
      finding("training","Phishing training overdue","Staff","Medium","Awareness","Operations lead","Complete the exercise and review how staff report suspicious mail.","Confirm the staff roster is complete and the reporting route receives a harmless practice message."),
      finding("review","Access review evidence missing","SOC 2 readiness","Medium","Compliance","Studio owner","Collect dated approval for client-project access.","Compare a fresh project access list to dated owner decisions and document remaining exceptions."),
      finding("ai","Project connector scope needs review","Code assistant","Medium","AI","Engineering lead","Limit project access to approved repositories and document the owner.","Compare the connector’s authorized repositories with its approved scope and have the named owner sign off.")
    ]
  }
};

export const evidence = {
  Patches: ["Software inventory", "Illustrative version numbers show the installed and target baselines.", ["Asset","Platform","Installed → target","Patch state"], "inventory"],
  Identity: ["Account coverage", "Sample account groups and access-review evidence.", ["Group","Scope","Observation"], "identity"],
  Payments: ["Payment activity", "Example payment patterns from a fictional observation period.", ["Channel","Sample activity","Observation"], "payments"],
  Awareness: ["Training results", "Fictional staff outcomes from a single exercise.", ["Activity","Result","Follow-up"], "awareness"],
  Compliance: ["Readiness evidence", "Sample evidence requests for an owner to review.", ["Framework","Evidence","Observation"], "readiness"],
  AI: ["AI tool register", "Example uses, data boundaries and approval decisions.", ["Tool","Data in scope","Decision"], "ai"]
};
