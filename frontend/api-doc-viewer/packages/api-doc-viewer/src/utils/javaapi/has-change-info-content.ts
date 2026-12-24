import type { JavaApiCompatibility } from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/node-value'

export function hasChangeInfoContent(compatibility: JavaApiCompatibility | undefined): compatibility is JavaApiCompatibility {
  return !!(compatibility?.severity && (
    compatibility.details
    || compatibility.changeTypes.length > 0
    || compatibility.binaryCompatible !== undefined
    || compatibility.sourceCompatible !== undefined
    || compatibility.semver
  ))
}
