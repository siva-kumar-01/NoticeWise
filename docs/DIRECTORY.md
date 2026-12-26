# Indian university directory

The registration search uses all 1,400 university entries in a snapshot downloaded on 25 December 2026 from [Indian Institutions Data](https://github.com/arpitagarwala/indian-institutions-data/blob/main/data/json/universities.json). The project extracts the Ministry of Education's [AISHE institutional directory](https://dashboard.aishe.gov.in/hedirectory/). See also the [government dataset description](https://aikosh.indiaai.gov.in/home/datasets/details/all_universities_as_per_aishe_dashboard.html). The snapshot is distributed under the [source project's MIT license](../hosted/UNIVERSITY-LICENSE.txt).

The extract contains only AISHE code, university name, state and a suggested website domain. This is a point-in-time university list. It does not include every affiliated college or guarantee coverage of newly established institutions. It contains no student or staff contact records.

## How email matching works

The import removes URL paths, leading www prefixes, invalid hosts, shared website domains and common generic hosts. It keeps 1,335 suggestions from the source and applies [65 reviewed records](DOMAIN-SOURCES.md). Each of the 1,400 AISHE codes now has a suggested domain. There are 1,397 distinct domains. Three pairs share a host. The server takes the campus from the selected code and checks its domain. It never groups records by the display name.

The directory reserves a more specific subdomain even when that campus has no members yet. For example, an address ending in `@jaipur.manipal.edu` belongs to U-0749. Choosing the parent university U-0234 with this address fails. An address on a shared domain can register with one of its listed codes. Each address can have only one account, and each code has a distinct internal university ID. Repeated names include state and code when a new campus is created. Previously linked IDs and ownership stay unchanged.

An institutional website can differ from an email domain. In **Super admin**, use **Set email domain** to configure a new campus without creating an administrator. For a campus already listed, use **Edit email domain**. Confirm the official host and enter it without the @ sign. The server rejects conflicting domains. Corrections apply to future registrations and changed email addresses. Existing members retain their IDs, logins, roles and notice history.

Accounts use one selected AISHE code and a university email address. The server checks the exact domain or a dot-separated subdomain. The first registration can establish a campus from the directory without an administrator. The selected role takes effect immediately. The domain groups members but does not prove affiliation, ownership of an address or faculty status. Only the super admin can appoint a university administrator.

## Updating the snapshot

1. Download the university JSON from the linked project. Review its license and data provenance.
2. Review [supplemental sources](../scripts/directory-sources.json), then run `node scripts/directory.mjs path/to/universities.json`. The script stops if the upstream source now supplies a host for a code with a manual entry.
3. Review `hosted/universities.json` for renamed, missing or reassigned codes and misleading domains. Reconcile any change with configured campuses before publication. Existing memberships and notices reference internal university IDs.
4. Update the directory count assertion and documentation when the source changes. Run the account and browser tests before deployment.
