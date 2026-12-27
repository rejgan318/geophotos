-- GeoPhotos plug-in for Lightroom Classic (tz.md, § 2.7): one command that opens photos in GeoPhotos.

return {
	LrSdkVersion = 14.0,
	LrSdkMinimumVersion = 6.0,

	LrToolkitIdentifier = 'io.github.rejgan318.geophotos.lightroom',
	LrPluginName = 'GeoPhotos',
	LrPluginInfoUrl = 'https://github.com/rejgan318/geophotos',

	-- File > Plug-in Extras: there in every module (the Library menu is only in Library).
	-- By keyboard: Alt, F, U, G.
	LrExportMenuItems = {
		{
			title = 'Open in &GeoPhotos',
			file = 'OpenInGeoPhotos.lua',
			enabledWhen = 'photosAvailable',
		},
	},

	VERSION = { major = 1, minor = 0, revision = 0 },
}
