/**
 * Builds the Onedesk panel for Excel (addin/) on its own, into dist-addin/, with the add-in file (manifest.xml) that
 * Excel loads it from. It is served at ADDIN_URL (GitHub Pages: scripts/publish-addin.mjs).
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
import sharp from 'sharp';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
export const ADDIN_URL = process.env.ADDIN_URL || 'https://shrisudhan04.github.io/Daybook/excel/';
const ADDIN_ID = '2e105849-a7f3-46df-816d-a573c93ca313';

const escape = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const manifest = (base) => {
  const u = (path) => escape(base + path);
  const icons = [16, 32, 80].map((n) => `<bt:Image id="Icon.${n}" DefaultValue="${u(`icon-${n}.png`)}"/>`).join('');
  const iconRefs = [16, 32, 80].map((n) => `<bt:Image size="${n}" resid="Icon.${n}"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<OfficeApp xmlns="http://schemas.microsoft.com/office/appforoffice/1.1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:bt="http://schemas.microsoft.com/office/officeappbasictypes/1.0" xmlns:ov="http://schemas.microsoft.com/office/taskpaneappversionoverrides" xsi:type="TaskPaneApp">
  <Id>${ADDIN_ID}</Id>
  <Version>${version}.0</Version>
  <ProviderName>Onedesk</ProviderName>
  <DefaultLocale>en-US</DefaultLocale>
  <DisplayName DefaultValue="Onedesk"/>
  <Description DefaultValue="Keeps sheets of this workbook and your Onedesk tables the same, both ways."/>
  <IconUrl DefaultValue="${u('icon-32.png')}"/>
  <HighResolutionIconUrl DefaultValue="${u('icon-64.png')}"/>
  <SupportUrl DefaultValue="https://github.com/shrisudhan04/Daybook"/>
  <AppDomains><AppDomain>${escape(new URL(base).origin)}</AppDomain></AppDomains>
  <Hosts><Host Name="Workbook"/></Hosts>
  <Requirements><Sets DefaultMinVersion="1.1"><Set Name="ExcelApi" MinVersion="1.7"/></Sets></Requirements>
  <DefaultSettings><SourceLocation DefaultValue="${u('index.html')}"/></DefaultSettings>
  <Permissions>ReadWriteDocument</Permissions>
  <VersionOverrides xmlns="http://schemas.microsoft.com/office/taskpaneappversionoverrides" xsi:type="VersionOverridesV1_0">
    <Hosts>
      <Host xsi:type="Workbook">
        <DesktopFormFactor>
          <FunctionFile resid="Taskpane.Url"/>
          <ExtensionPoint xsi:type="PrimaryCommandSurface">
            <OfficeTab id="TabHome">
              <Group id="Onedesk.Group">
                <Label resid="Onedesk.Label"/>
                <Icon>${iconRefs}</Icon>
                <Control xsi:type="Button" id="Onedesk.Open">
                  <Label resid="Onedesk.Label"/>
                  <Supertip><Title resid="Onedesk.Label"/><Description resid="Onedesk.Tip"/></Supertip>
                  <Icon>${iconRefs}</Icon>
                  <Action xsi:type="ShowTaskpane">
                    <TaskpaneId>Office.AutoShowTaskpaneWithDocument</TaskpaneId>
                    <SourceLocation resid="Taskpane.Url"/>
                  </Action>
                </Control>
              </Group>
            </OfficeTab>
          </ExtensionPoint>
        </DesktopFormFactor>
      </Host>
    </Hosts>
    <Resources>
      <bt:Images>${icons}</bt:Images>
      <bt:Urls><bt:Url id="Taskpane.Url" DefaultValue="${u('index.html')}"/></bt:Urls>
      <bt:ShortStrings><bt:String id="Onedesk.Label" DefaultValue="Onedesk"/></bt:ShortStrings>
      <bt:LongStrings><bt:String id="Onedesk.Tip" DefaultValue="Open the Onedesk panel: sheets of this workbook and your Onedesk tables change together."/></bt:LongStrings>
    </Resources>
  </VersionOverrides>
</OfficeApp>
`;
};

/** Writes manifest.xml and the icons Excel asks for next to the panel. */
function addinFiles() {
  return {
    name: 'onedesk-addin-files',
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'manifest.xml', source: manifest(ADDIN_URL) });
      const icon = readFileSync(new URL('./public/icon-192.png', import.meta.url));
      this.emitFile({ type: 'asset', fileName: 'icon-192.png', source: icon });
      for (const n of [16, 32, 64, 80]) this.emitFile({ type: 'asset', fileName: `icon-${n}.png`, source: await sharp(icon).resize(n, n).png().toBuffer() });
    },
  };
}

export default defineConfig({
  root: here('./addin'),
  base: './',
  envDir: here('.'),
  publicDir: false,
  plugins: [react(), addinFiles()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  server: { port: 5235, host: '127.0.0.1' },
  build: { outDir: here('./dist-addin'), emptyOutDir: true },
});
