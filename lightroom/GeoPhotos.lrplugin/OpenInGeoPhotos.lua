-- File > Plug-in Extras > Open in GeoPhotos (tz.md, § 2.7): passes the paths of the original files
-- to GeoPhotos. The catalog and the files are not changed.

local LrApplication = import 'LrApplication'
local LrDialogs = import 'LrDialogs'
local LrFileUtils = import 'LrFileUtils'
local LrPathUtils = import 'LrPathUtils'
local LrTasks = import 'LrTasks'

-- cmd.exe takes a command of up to 8191 characters; a longer list goes in several commands, and
-- GeoPhotos, one window only, puts them all on one strip.
local MAX_COMMAND = 7800

-- The length in characters: Lua counts the bytes of UTF-8.
local function length( s )
	local _, n = s:gsub( '[^\128-\191]', '' )
	return n
end

-- The plug-in is in resources\lightroom\GeoPhotos.lrplugin next to GeoPhotos.exe.
local function programPath()
	local folder = _PLUGIN.path
	for _ = 1, 3 do
		folder = folder and LrPathUtils.parent( folder )
	end
	return folder and LrPathUtils.child( folder, 'GeoPhotos.exe' )
end

-- The files of the photos, each once (virtual copies share a file), and how many are not on disk.
local function filesOf( catalog, photos )
	local raw = catalog:batchGetRawMetadata( photos, { 'path' } )
	local files, seen, missing = {}, {}, 0
	for _, photo in ipairs( photos ) do
		local path = raw[ photo ] and raw[ photo ].path
		if path and not seen[ path ] then
			seen[ path ] = true
			if LrFileUtils.exists( path ) == 'file' then
				files[ #files + 1 ] = path
			else
				missing = missing + 1
			end
		end
	end
	return files, missing
end

-- "start" does not wait for the program to close; the outer quotes are for cmd.exe. Each command
-- in a task of its own: should Lightroom wait for GeoPhotos all the same, the others still go.
local function run( command )
	LrTasks.startAsyncTask( function()
		LrTasks.execute( '"' .. command .. ' >nul 2>nul"' )
	end )
	LrTasks.sleep( 0.2 )
end

LrTasks.startAsyncTask( function()
	local program = programPath()
	if not program or LrFileUtils.exists( program ) ~= 'file' then
		LrDialogs.message(
			'GeoPhotos.exe was not found.',
			'The plug-in must stay in the GeoPhotos folder, in resources\\lightroom. Add it from there in File > Plug-in Manager.',
			'critical'
		)
		return
	end

	-- The selected photos; with one or none selected, all that the filter shows.
	local catalog = LrApplication.activeCatalog()
	local files, missing = filesOf( catalog, catalog:getMultipleSelectedOrAllPhotos() )

	-- The current photo of Lightroom becomes the only selected one in GeoPhotos: otherwise all the
	-- added photos would be, and a drop of one of them onto the map would place them all.
	local current = catalog:getTargetPhoto()
	current = current and current:getRawMetadata( 'path' )
	if not current or LrFileUtils.exists( current ) ~= 'file' then
		current = files[ 1 ]
	end
	local start = 'start "" "' .. program .. '" --current "' .. ( current or '' ) .. '"'

	local free = MAX_COMMAND - length( start )
	local arguments, size = '', 0
	for _, path in ipairs( files ) do
		local argument = ' "' .. path .. '"'
		if size > 0 and size + length( argument ) > free then
			run( start .. arguments )
			arguments, size = '', 0
		end
		arguments = arguments .. argument
		size = size + length( argument )
	end
	if size > 0 then
		run( start .. arguments )
	end

	if missing > 0 then
		LrDialogs.message( 'Photos not found on disk and not opened: ' .. missing, nil, 'warning' )
	end
end )
