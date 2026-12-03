/**
 * Default `.pkg` file name for a sideloaded app: `<Name>_<version>.pkg`, ASCII-safe. The Application Packager
 * prefills its File Name field with it and the MCP `create_package` op uses it when no name is given.
 */
export function defaultPackageFileName(name: string, version: string): string {
  const slug = name.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'app';
  return `${version ? `${slug}_${version}` : slug}.pkg`;
}
