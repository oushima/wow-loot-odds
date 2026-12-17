export const classColors = {
  'Death Knight': '#ed526a', 'Demon Hunter': '#dc74ff', Druid: '#ff9738',
  Evoker: '#62c7aa', Hunter: '#aad372', Mage: '#3fc7eb', Monk: '#00ff98',
  Paladin: '#f48cba', Priest: '#ffffff', Rogue: '#fff468', Shaman: '#549dff',
  Warlock: '#ad9ff0', Warrior: '#c69b6d',
}
export type ClassName = keyof typeof classColors
export type Profile = { name: string, realm: string, className: ClassName }
export const classOptions: [string, string][] = Object.keys(classColors).map(key => [key, key])
export const classIcon = (key: ClassName) => './classes/' + key.toLowerCase().replaceAll(' ', '') + '.jpg'
export const fullName = (profile: Profile) => profile.name + '-' + profile.realm
export const normalizeName = (value: string) => value.trim().normalize('NFC').toLowerCase()
export const profileKey = (profile: Profile) => normalizeName(fullName(profile))

export function validProfile(profile: Profile) {
  return !!profile && typeof profile.name === 'string' && !!profile.name.trim() && profile.name === profile.name.trim()
    && typeof profile.realm === 'string' && !!profile.realm.trim() && profile.realm === profile.realm.trim()
    && typeof profile.className === 'string' && Object.hasOwn(classColors, profile.className)
}

export function copyProfile(profile: Profile): Profile {
  return { name: profile.name, realm: profile.realm, className: profile.className }
}

export function matchesProfile(profile: Profile, label: string) {
  return validProfile(profile) && fullName(profile) === label
}

export function canLink(name: string | undefined, profile: Profile) {
  return !name || normalizeName(name) === normalizeName(profile.name) || normalizeName(name) === profileKey(profile)
}
