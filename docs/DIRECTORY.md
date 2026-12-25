# Indian university directory

The registration search uses all 1,400 university entries in a snapshot downloaded on 25 December 2026 from [Indian Institutions Data](https://github.com/arpitagarwala/indian-institutions-data/blob/main/data/json/universities.json). The project extracts the Ministry of Education's [AISHE institutional directory](https://dashboard.aishe.gov.in/hedirectory/). See also the [government dataset description](https://aikosh.indiaai.gov.in/home/datasets/details/all_universities_as_per_aishe_dashboard.html). The snapshot is distributed under the [source project's MIT license](../hosted/UNIVERSITY-LICENSE.txt).

The extract contains only AISHE code, university name, state and a suggested website domain. This is a point-in-time university list. It does not include every affiliated college or guarantee coverage of newly established institutions. It contains no student or staff contact records.

## How email matching works

The import removes URL paths, leading www prefixes, invalid hosts, shared website domains and common generic hosts. There are 1,335 unique suggestions. Website domains can differ from institutional email domains. A campus administrator must verify the email domain during setup. The configured value takes precedence over the suggestion. Missing suggestions require the administrator to enter the official email domain.

Accounts use one selected AISHE code and a university email address. The server checks the exact domain or a dot-separated subdomain. The shared domain never establishes faculty status. Applications without an assigned campus administrator remain pending. A verified administrator must review each requested affiliation and send a one-time activation code to the registered university address.

## Updating the snapshot

1. Download the university JSON from the linked project. Review its license and data provenance.
2. Run `node scripts/directory.mjs path/to/universities.json`.
3. Review `hosted/universities.json` for renamed, missing or reassigned codes and misleading domains. Reconcile any change with configured campuses before publication. Existing memberships and notices reference internal university IDs.
4. Update the directory count assertion and documentation when the source changes. Run the account and browser tests before deployment.
