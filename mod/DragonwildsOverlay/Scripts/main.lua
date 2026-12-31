-- Version 15
-- (Raise that number with every change. The overlay replaces a lower one in the game's folder.)
-- The game's side of Dragonwilds Overlay. Ten times a second it writes where your character is,
-- and it puts the markers chosen in the overlay on the game's own map. In dungeons, which no map was found of,
-- it takes pictures from above for the overlay's minimap. It also says where the lodestones in your world and the enemies near you are,
-- and which crafting station is open.
-- Everything goes through small files in %LOCALAPPDATA%\DragonwildsOverlay. Nothing is sent anywhere.
local UEHelpers = require("UEHelpers")

local home = os.getenv("LOCALAPPDATA")
if not home then
  print("[DragonwildsOverlay] No LOCALAPPDATA folder, so nothing can be shared with the overlay.\n")
  return
end
local folder = home .. "\\DragonwildsOverlay\\"

-- mod-log.txt says what the mod found, for when something doesn't work.
local logged = {}
local function log(text)
  if logged[text] then return end
  logged[text] = true
  print("[DragonwildsOverlay] " .. text .. "\n")
  local file = io.open(folder .. "mod-log.txt", "a")
  if file then file:write(os.date("%Y-%m-%d %H:%M:%S "), text, "\n"); file:close() end
end

local function valid(object)
  return object ~= nil and object:IsValid()
end

-- Calls fn with every setting an object has, including those it inherits.
local function eachProperty(object, fn)
  local class = object:GetClass()
  while valid(class) do
    class:ForEachProperty(fn)
    class = class:GetSuperStruct()
  end
end

-- ---- Is a menu open? -----------------------------------------------------------
-- The overlay hides its minimap when the game shows anything other than the normal playing screen.
local buildFlags = {} -- class name -> names of its yes/no settings that mention building

local function isBuilding(object)
  local class = object:GetClass():GetFName():ToString()
  if not buildFlags[class] then
    local found = {}
    eachProperty(object, function(property)
      local name = property:GetFName():ToString()
      -- Such as bIsBuilding or bInBuildMode, but not bCanBuild, which can be on all the time.
      if name:lower():find("build") and (name:find("^bIs") or name:find("^bIn") or name:find("Mode"))
        and property:IsA(PropertyTypes.BoolProperty) then
        found[#found + 1] = name
      end
    end)
    buildFlags[class] = found
    log("Building settings on " .. class .. ": " .. (#found > 0 and table.concat(found, " ") or "none"))
  end
  for _, name in ipairs(buildFlags[class]) do
    if object[name] == true then return true end
  end
  return false
end

local function menuOpen(controller, pawn)
  return controller.bShowMouseCursor == true or controller:IsLookInputIgnored() == true
    or isBuilding(controller) or isBuilding(pawn)
end

-- Which one it is. Pinned recipes stay up in the inventory. These parts of the game's screens tell them apart,
-- as found with Ctrl+F9 on 2026-12-28. The game shows more than one of them at a time.
local PARTS = {
  WBP_Building_MainPanel_C = "building", WBP_Panel_Building_C = "build",
  WBP_ProcessingStation_MainPanel_C = "process", WBP_Panel_Processing_C = "compost", WBP_Composter_Body_C = "compost",
  WBP_Panel_PrayerFuel_C = "fuel", WBP_PrayerFuel_StationBody_C = "fuel", WBP_Enchanting_StationBody_C = "enchant",
  WBP_PrayerFuel_MainPanel_C = "othermain", WBP_Composter_MainPanel_C = "othermain", WBP_Enchanting_MainPanel_C = "othermain",
  WBP_WorldActorInventory_MainPanel_C = "chest", WBP_Panel_C = "craft", WBP_DominionMinimap_C = "map",
  WBP_Inventory_MainPanel_C = "items", WBP_Inventory_EquipmentBar_C = "gear", WBP_HUD_Compass_C = "compass",
}
local parts = nil -- { { kind, widget } }, kept because looking through all widgets takes a while

local function findParts()
  parts = {}
  for _, widget in ipairs(FindAllOf("UserWidget") or {}) do
    if valid(widget) then
      local kind = PARTS[widget:GetClass():GetFName():ToString()]
      if kind then parts[#parts + 1] = { kind, widget } end
    end
  end
end

local function lookAtParts()
  local on = {}
  for _, part in ipairs(parts) do
    if not valid(part[2]) then parts = nil; return nil end
    if part[2]:IsVisible() then on[part[1]] = true end
  end
  if on.build or on.building or on.chest or on.craft then return "menu", on end
  if on.map then return "map", on end
  if on.items and on.gear and on.compass then return "inventory", on end
  return "menu", on
end

-- ---- Which crafting station? -----------------------------------------------------
-- station.txt gets what could name it: the class of the station the player is using, and the words on its screen.
-- The overlay picks the station out of those, so that a mistake there can be put right without restarting the game.
-- One "open craft", "open process" or "open other" line, then "class ...", "panel shown ..." or "panel covered ..." and "text ..." lines, then "end". Only "end" when none is open.
local MOST_PARTS, MOST_TEXTS = 1500, 80
local stationTold = nil

local function writeStation(lines)
  lines[#lines + 1] = "end"
  local text = table.concat(lines, "\n") .. "\n"
  if text == stationTold then return end
  local file = io.open(folder .. "station.txt", "w")
  if not file then return end
  file:write(text)
  file:close()
  stationTold = text
end

local classes = {}
local function isWidget(widget, path)
  if not valid(classes[path]) then classes[path] = StaticFindObject(path) end
  return valid(classes[path]) and widget:IsA(classes[path])
end
local USER, SWITCHER = "/Script/UMG.UserWidget", "/Script/UMG.WidgetSwitcher"

-- Adds the words that show in a widget and everything in it, from top to bottom.
local function readTexts(widget, texts, seen)
  if not valid(widget) or seen.count >= MOST_PARTS or #texts >= MOST_TEXTS then return end
  seen.count = seen.count + 1
  if not widget:IsVisible() then return end
  if isWidget(widget, USER) then
    local tree = widget.WidgetTree
    if valid(tree) then readTexts(tree.RootWidget, texts, seen) end
  elseif isWidget(widget, "/Script/UMG.PanelWidget") then
    for i = 0, widget:GetChildrenCount() - 1 do readTexts(widget:GetChildAt(i), texts, seen) end
  elseif isWidget(widget, "/Script/UMG.TextBlock") then
    local text = widget:GetText():ToString():gsub("%s+", " ")
    if #text > 2 and #text < 60 and not seen[text] then seen[text] = true; texts[#texts + 1] = text end
  end
end

-- What keeps a widget off the screen, or nil. Its own IsVisible doesn't tell when something around it is hidden or shows another page.
local function coveredBy(widget)
  for _ = 1, 60 do
    local name = widget:GetClass():GetFName():ToString()
    if not widget:IsVisible() then return name end
    if isWidget(widget, "/Script/CommonUI.CommonActivatableWidget") and not widget:IsActivated() then return name .. " (not active)" end
    local around = widget:GetParent()
    if valid(around) then
      if isWidget(around, SWITCHER) then
        local page = around:GetActiveWidget()
        if valid(page) and page:GetAddress() ~= widget:GetAddress() then return name .. " (another page)" end
      end
    else
      local tree = widget:GetOuter()
      around = valid(tree) and tree:GetOuter() or nil
      if not valid(around) or not isWidget(around, USER) then return nil end
    end
    widget = around
  end
  return nil
end

-- Stations with a list of recipes and those with slots have a part that is only there while they're open.
-- The inventory shows its compass, and the other screens have a part of their own.
local function stationKind(on)
  if not on.gear or on.compass or on.chest or on.map or on.building then return nil end
  return on.craft and "craft" or on.process and "process" or nil
end

-- The compost bins, incense burners and vessels can show the same parts as the inventory or a chest, so for those
-- it takes a look at whether their own screen is really there.
local FRAMES = { compost = "other", fuel = "other", enchant = "other" }
local function otherOpen()
  for _, part in ipairs(parts or {}) do
    if valid(part[2]) and (part[1] == "othermain" and part[2]:IsVisible() or FRAMES[part[1]] and not coveredBy(part[2])) then return true end
  end
  return false
end

-- A "panel" line for each part of that kind, saying whether it's really on screen, and then its words.
local function readPanels(kind, lines)
  local chosen = {}
  for _, part in ipairs(parts or {}) do
    if part[1] == kind or FRAMES[part[1]] == kind then chosen[#chosen + 1] = part end
  end
  -- Around the slots of a station such as the Tannery. Whether the title is in this one or in its own part isn't known.
  for _, part in ipairs(kind == "process" and parts or {}) do
    if part[1] == "compost" then chosen[#chosen + 1] = part end
  end
  for _, part in ipairs(chosen) do
    local ok, cover = pcall(coveredBy, part[2])
    if not ok then log("Couldn't tell whether a station's part is on screen: " .. tostring(cover)); cover = nil end
    local texts = {}
    local read, problem = pcall(readTexts, part[2], texts, { count = 0 })
    if not read then log("Couldn't read the station's screen: " .. tostring(problem)) end
    lines[#lines + 1] = "panel " .. (cover and "covered " or "shown ") .. part[2]:GetClass():GetFName():ToString() .. (cover and " by " .. cover or "")
    for _, text in ipairs(texts) do lines[#lines + 1] = "text " .. text end
  end
end

local function describeStation(controller, kind)
  local lines = { "open " .. kind }
  local ok, problem = pcall(function()
    local station = controller.CurrentCraftingStation
    if valid(station) then lines[#lines + 1] = "class " .. station:GetClass():GetFName():ToString() end
  end)
  if not ok then log("Couldn't read the station in use: " .. tostring(problem)) end
  readPanels(kind, lines)
  -- For when a station isn't recognised.
  log("Station screen: " .. table.concat(lines, " | ", 1, math.min(#lines, kind == "other" and 60 or 24)))
  writeStation(lines)
end

writeStation({})

local since = 0 -- how many turns a menu has been open
local onNow = nil -- the parts seen in the last look

-- The words can come a moment after the screen does, so it's read a few times and then left alone.
local READ_AT = { [3] = true, [6] = true, [12] = true, [25] = true }

local other = false -- a compost bin or the like was open at the last look

local function updateStation(controller)
  if since == 0 then other = false; writeStation({}); return end
  local kind = onNow and stationKind(onNow)
  if not kind and (READ_AT[since] or since % 5 == 0) then other = otherOpen() end
  if not kind and other then kind = "other" end
  if not kind then writeStation({}) elseif READ_AT[since] or stationTold == "end\n" then describeStation(controller, kind) end
end

local function whichMenu()
  since = since + 1
  if not parts then findParts() end
  local screen, on = lookAtParts()
  -- The game may only make a screen when it's first opened.
  if since == 4 then
    findParts()
    screen, on = lookAtParts()
  end
  onNow = on
  if since == 6 and on then
    local names = {}
    for name in pairs(on) do names[#names + 1] = name end
    table.sort(names)
    log("Screen taken for " .. screen .. ": " .. table.concat(names, " "))
  end
  return screen or "menu"
end

-- Ctrl+F9 writes down what is on screen, to teach a later version to recognise it.
local function describeScreen()
  local controller = UEHelpers:GetPlayerController()
  if not valid(controller) then return end
  local lines, seen = {}, {}
  for _, widget in ipairs(FindAllOf("UserWidget") or {}) do
    if valid(widget) and widget:IsVisible() then
      local name = widget:GetClass():GetFName():ToString()
      if not seen[name] then seen[name] = true; lines[#lines + 1] = "widget " .. name end
    end
  end
  for title, object in pairs({ controller = controller, pawn = controller.Pawn }) do
    if valid(object) then
      eachProperty(object, function(property)
        local name = property:GetFName():ToString()
        local value = property:IsA(PropertyTypes.BoolProperty) and (" " .. tostring(object[name])) or ""
        lines[#lines + 1] = title .. " " .. name .. value
      end)
    end
  end
  table.sort(lines)
  for _, kind in ipairs({ "craft", "process", "other" }) do pcall(readPanels, kind, lines) end
  local path = folder .. "screen-" .. os.date("%H%M%S") .. ".txt"
  local file = io.open(path, "w")
  if not file then return end
  file:write(table.concat(lines, "\n"), "\n")
  file:close()
  log("Wrote " .. path)
end

-- ---- Position ----------------------------------------------------------------
local count = 0

local function writePosition(controller, pawn)
  local at = pawn:K2_GetActorLocation()
  local facing = pawn:K2_GetActorRotation()
  local ok, menu = pcall(menuOpen, controller, pawn)
  if not ok then log("Couldn't tell whether a menu is open: " .. tostring(menu)) end
  local screen = "play"
  if ok and menu then
    local found, name = pcall(whichMenu)
    if not found then log("Couldn't tell which menu is open: " .. tostring(name)); parts = nil end
    screen = found and name or "menu"
  else
    since = 0
  end
  local told, problem = pcall(updateStation, controller)
  if not told then log("Station failed: " .. tostring(problem)) end
  -- Opened each time so the overlay can read it in between. Fails quietly if the overlay has never run.
  local file = io.open(folder .. "position.txt", "w")
  if not file then return end
  count = count + 1
  file:write(string.format("%.1f %.1f %.1f %.1f %d %s end\n", at.X, at.Y, at.Z, facing.Yaw, count,
    screen))
  file:close()
end

-- ---- Icons on the game's map ---------------------------------------------------
-- The game draws its map with a plugin whose icons are components placed in the world.
-- Ours all belong to one actor, so removing that actor removes them together.
local PER_TURN = 40 -- icons added each time, so the game doesn't stutter

local list = nil    -- { revision, size, points = { { picture, x, y } } } from icons.txt
local holder = nil  -- the actor that owns our icons
local old = nil     -- the one with the icons of the list before, which stays until the new ones are up
local textures = {} -- picture number -> texture
local done = 0      -- how many of list.points have been handled
local failure = nil
local iconClass = nil
local has = nil     -- names of the icon class's settings and functions

local function readList()
  local file = io.open(folder .. "icons.txt", "r")
  if not file then return nil end
  local revision, size = (file:read("l") or ""):match("^(%d+) ([%d%.]+)$")
  if not revision or (list and list.revision == revision) then file:close(); return nil end
  local points, complete = {}, false
  for line in file:lines() do
    if line == "end" then complete = true; break end
    local picture, x, y = line:match("^(%d+) (-?[%d%.]+) (-?[%d%.]+)$")
    if picture then points[#points + 1] = { picture, tonumber(x), tonumber(y) } end
  end
  file:close()
  -- Still being written, so look again next time.
  if not complete then return nil end
  return { revision = revision, size = tonumber(size), points = points }
end

local function report()
  local file = io.open(folder .. "icons-shown.txt", "w")
  if not file then return end
  file:write(string.format("%s %d %s end\n", list.revision, #list.points, failure and "failed" or "ok"))
  file:close()
end

local function findIconClass()
  iconClass = StaticFindObject("/Script/MinimapPlugin.MapIconComponent")
  if not valid(iconClass) then error("the game's map icon class wasn't found") end
  has = {}
  local names = {}
  local function note(member)
    local name = member:GetFName():ToString()
    has[name] = true
    names[#names + 1] = name
  end
  iconClass:ForEachProperty(note)
  iconClass:ForEachFunction(note)
  log("Map icons can use: " .. table.concat(names, " "))
end

local function texture(picture, world)
  if not valid(textures[picture]) then
    local library = StaticFindObject("/Script/Engine.Default__KismetRenderingLibrary")
    local file = folder .. "icons\\" .. list.revision .. "-" .. picture .. ".png"
    textures[picture] = library:ImportFileAsTexture2D(world, file)
    if not valid(textures[picture]) then error("the game couldn't open an icon picture") end
  end
  return textures[picture]
end

local function addIcon(point, z, world)
  local icon = holder:AddComponentByClass(iconClass, true, {
    Rotation = { X = 0, Y = 0, Z = 0, W = 1 },
    Translation = { X = point[2], Y = point[3], Z = z },
    Scale3D = { X = 1, Y = 1, Z = 1 },
  }, false)
  if not valid(icon) then error("the game didn't create an icon") end
  if has.SetIconTexture then icon:SetIconTexture(texture(point[1], world))
  elseif has.IconTexture then icon.IconTexture = texture(point[1], world)
  else error("map icons have no picture setting") end
  if has.IconSizeUnit then icon.IconSizeUnit = 0 end -- pixels, not world units
  if has.IconSize then icon.IconSize = list.size end
  if has.bIconInteractable then icon.bIconInteractable = false end -- leave clicks to the game's icons
end

local function removeOld()
  if valid(old) then old:K2_DestroyActor() end
  old = nil
end

local function clear()
  removeOld()
  if valid(holder) then holder:K2_DestroyActor() end
  holder = nil
  textures = {}
  done = 0
end

local function updateIcons(pawn, look)
  if look then
    local new = readList()
    if new then
      -- Without the old icons while the new ones are being added, the map would be bare for seconds.
      -- If those weren't complete themselves, the ones before them are the better ones to keep.
      if #new.points > 0 and valid(holder) and not failure then
        if done >= #list.points or not valid(old) then
          removeOld()
          old = holder
        else
          holder:K2_DestroyActor()
        end
        holder = nil
        textures = {}
        done = 0
      else
        clear()
      end
      list = new
      failure = nil
      if #list.points == 0 then report() end
    end
  end
  if not list or failure or #list.points == 0 then return end
  -- Loading another world takes our icons with it, so put them back.
  if done > 0 and not valid(holder) then clear() end
  if done >= #list.points then return end

  local ok, problem = pcall(function()
    if not has then findIconClass() end
    local world = pawn:GetWorld()
    if not valid(holder) then
      holder = world:SpawnActor(StaticFindObject("/Script/Engine.Actor"), { X = 0, Y = 0, Z = 0 }, { Pitch = 0, Yaw = 0, Roll = 0 })
      if not valid(holder) then error("the game didn't create a holder for the icons") end
    end
    local z = pawn:K2_GetActorLocation().Z
    for i = done + 1, math.min(done + PER_TURN, #list.points) do
      addIcon(list.points[i], z, world)
      done = i
    end
  end)
  if not ok then
    -- The overlay goes back to drawing the icons itself.
    failure = tostring(problem)
    log("Icons on the game's map failed: " .. failure)
    pcall(clear)
    report()
  elseif done >= #list.points then
    removeOld()
    log("Icons on the game's map are ready.")
    report()
  end
end

-- ---- Pictures of dungeons ------------------------------------------------------
-- Dungeons are off the surface map, and no map of them was found in the game. So a camera just above the player's head, which
-- leaves out the ceiling, looks straight down and takes a picture of each square near the player.
-- The overlay asks for this in dungeons.txt: "on minX maxX minY maxY end" with the edges of the surface map, or "off end".
-- Each picture is dungeon\<x>_<y>_<z>.png, counted in squares from the middle of the world. North is up. z is the player's height.
-- The overlay lists the ones it has in dungeon-kept.txt, with "end" at the end. Those aren't taken again, because each one costs the game a moment.
-- Just before it comes <x>_<y>_<z>_under.png, from below the player's floor. What is the same on both is on a lower level.
local SQUARE = 2560     -- game units, the same as in the overlay's src/dungeon.js
local PIXELS = 256     -- on a minimap at its usual size and zoom, a square is about 150 pixels wide
local ABOVE = 150       -- how far above the middle of the player the camera is
local UNDER = 330       -- how far below the middle of the player the second picture is taken. Their feet are about 90 below.
local OTHER_FLOOR = 250 -- a square is taken again when the player is this much higher or lower than every time before
local EARLY = 20        -- looks after entering a dungeon, half a second each, in which it may still be loading
local AGAIN = 20        -- seconds until a square that was taken early is taken a second time

local surface = nil -- edges of the surface map, while pictures are wanted
local taken = {}    -- "x_y" -> list of { z, again }, one for each height. again: when to take it once more, if ever
local pending = nil -- { square, record }: the picture from below is saved, and this one comes next
local drawn = nil   -- { square, record, under }: what is on target and has to be saved
local rest = 0      -- no new picture before this time
local below = 0     -- how many looks in a row the player has been in a dungeon
local lastZ = 0
local target = nil  -- what the camera draws on
local gaveUp = false
local longest = 0  -- ms

local function readWanted()
  local file = io.open(folder .. "dungeons.txt", "r")
  if not file then surface = nil; return end
  local text = file:read("a") or ""
  file:close()
  if text:match("^off end") then surface = nil; return end
  local a, b, c, d = text:match("^on (-?%d+) (-?%d+) (-?%d+) (-?%d+) end")
  -- Anything else is still being written.
  if a then surface = { tonumber(a), tonumber(b), tonumber(c), tonumber(d) } end
end

-- Adds what the overlay has kept from other times.
local function readKept()
  local file = io.open(folder .. "dungeon-kept.txt", "r")
  if not file then return end
  local text = file:read("a") or ""
  file:close()
  for x, y, z in text:gmatch("(-?%d+)_(-?%d+)_(-?%d+)") do
    local name, there = x .. "_" .. y, false
    taken[name] = taken[name] or {}
    for _, record in ipairs(taken[name]) do there = there or record.z == tonumber(z) end
    if not there then table.insert(taken[name], { z = tonumber(z) }) end
  end
end

-- The nearest square around the player that has no good picture from about this height yet, and its old record if there is one.
local function nextSquare(at)
  local px, py = math.floor(at.X / SQUARE), math.floor(at.Y / SQUARE)
  local best, bestFar, bestOld
  for x = px - 1, px + 1 do
    for y = py - 1, py + 1 do
      local old = nil
      for _, record in ipairs(taken[x .. "_" .. y] or {}) do
        local off = math.abs(record.z - at.Z)
        if off <= OTHER_FLOOR and (not old or off < math.abs(old.z - at.Z)) then old = record end
      end
      if not old or (old.again and os.time() >= old.again) then
        local far = ((x + 0.5) * SQUARE - at.X) ^ 2 + ((y + 0.5) * SQUARE - at.Y) ^ 2
        if not best or far < bestFar then best, bestFar, bestOld = { x, y }, far, old end
      end
    end
  end
  return best, bestOld
end

-- Turns the camera to look straight down with north, which is -Y, at the top.
-- In 0.19.0's first test the turn given when it was made came out sideways, so it's set afterwards and checked.
local function lookDown(camera)
  for _, turn in ipairs({ { Pitch = -90, Yaw = -90, Roll = 0 }, { Pitch = 0, Yaw = -90, Roll = -90 } }) do
    camera:K2_SetActorRotation(turn, true)
    if camera:GetActorForwardVector().Z < -0.99 and camera:GetActorRightVector().X > 0.99 then return end
  end
  local now, ahead = camera:K2_GetActorRotation(), camera:GetActorForwardVector()
  error(string.format("the camera doesn't turn down: pitch %.1f yaw %.1f roll %.1f, ahead %.2f %.2f %.2f",
    now.Pitch, now.Yaw, now.Roll, ahead.X, ahead.Y, ahead.Z))
end

-- Only asks the game to draw it. It's saved half a second later by savePicture, because saving waits until the drawing is done.
local function takePicture(square, pawn, height)
  local world = pawn:GetWorld()
  local library = StaticFindObject("/Script/Engine.Default__KismetRenderingLibrary")
  if not valid(target) then
    -- 2 is one byte for each colour, which is saved as PNG.
    target = library:CreateRenderTarget2D(world, PIXELS, PIXELS, 2, { R = 0, G = 0, B = 0, A = 1 }, false, false)
    if not valid(target) then error("the game didn't create a picture") end
  end
  local camera = world:SpawnActor(StaticFindObject("/Script/Engine.SceneCapture2D"),
    { X = (square[1] + 0.5) * SQUARE, Y = (square[2] + 0.5) * SQUARE, Z = height },
    { Pitch = 0, Yaw = 0, Roll = 0 })
  if not valid(camera) then error("the game didn't create a camera") end
  local ok, problem = pcall(function()
    lookDown(camera)
    local lens = camera.CaptureComponent2D
    if not valid(lens) then error("the camera has no lens") end
    local can = {}
    eachProperty(lens, function(property) can[property:GetFName():ToString()] = true end)
    local function set(name, value) if can[name] then lens[name] = value end end
    set("bCaptureEveryFrame", false)
    set("bCaptureOnMovement", false)
    set("ProjectionType", 1) -- no perspective
    set("OrthoWidth", SQUARE)
    -- These would move the edge that cuts off the ceiling.
    set("bAutoCalculateOrthoPlanes", false)
    set("bUpdateOrthoPlanes", false)
    set("bUseCameraHeightAsViewTarget", false)
    set("LODDistanceFactor", 2) -- simpler shapes, which don't show at this size
    set("CaptureSource", 7) -- plain colours without light, because dungeons are dark
    lens.TextureTarget = target
    lens:HideActorComponents(pawn, true)
    lens:CaptureScene()
  end)
  camera:K2_DestroyActor()
  if not ok then error(problem, 0) end
end

local function savePicture(pawn, name)
  if not valid(target) then error("the picture is gone") end
  local started = os.clock()
  StaticFindObject("/Script/Engine.Default__KismetRenderingLibrary")
    :ExportRenderTarget(pawn:GetWorld(), target, folder .. "dungeon", name .. ".png")
  local ms = (os.clock() - started) * 1000
  -- Slow computers get longer pauses, so that this never takes more than about a twentieth of the game's time.
  rest = os.clock() + ms / 1000 * 20 - 0.5
  if ms >= longest + 5 then
    longest = ms
    log(string.format("Saving a dungeon picture took %.0f ms", ms))
  end
end

-- What the game itself has for a map here goes in the log once, in case a later version can use that instead.
local function noteBackgrounds()
  for _, class in ipairs({ "MapBackground", "BP_DungeonMapBackground_C", "BP_MiniMapManager_C" }) do
    local names = {}
    for _, object in ipairs(FindAllOf(class) or {}) do
      if valid(object) and #names < 20 then names[#names + 1] = object:GetFullName() end
    end
    log("In a dungeon, " .. class .. ": " .. (#names > 0 and table.concat(names, " | ") or "none"))
  end
end

-- ---- Things in dungeons ----------------------------------------------------------
-- Writes things.txt: "at x y" for the player, then "kind x y z" for each vault core, chest, anima vent and ore node, then "end".
-- Going through everything in the game takes a moment, so one kind at a time, and only after walking a bit or waiting.
local THINGS = {
  { kind = "core", class = "BP_Vault_Plinth_Core_C" },
  { kind = "chest", class = "BP_LootChest_Base_C" },
  { kind = "vent", class = "BP_AnimaVent_C" },
  -- How these three are related isn't known. What is found twice is only written once.
  { kind = "ore", class = "BP_OreNode_Base_C" },
  { kind = "ore", class = "BP_OreNode_C" },
  { kind = "ore", class = "BP_MiningRock_Base_C" },
}
-- The kinds of rock to show. Bluerite is how the game spells one of its files.
local ORES = { Bluerite = "Blurite" }
for _, ore in ipairs({ "Adamantite", "Blurite", "Clay", "Coal", "Copper", "Gold", "Granite", "Gypsum", "Iron", "Limestone",
  "Luminite", "Mithril", "Runite", "Sandstone", "Silver", "Tin" }) do ORES[ore] = ore end
local REACH = 30000 -- game units around the player. Dungeons lie further apart than they are wide.
local WALK = 1000
local WAIT = 30     -- seconds
local slowest = 0

-- What a vent gives, such as "Fire". One of its settings holds the data named AVD_Fire.
local ventSetting = nil
local function ventRune(vent)
  local function read(name)
    local ok, rune = pcall(function()
      local value = vent[name]
      return valid(value) and value:GetFName():ToString():match("^AVD_(%a+)") or nil
    end)
    return ok and rune or nil
  end
  if ventSetting then return read(ventSetting) end
  local found = nil
  eachProperty(vent, function(property)
    if found or not property:IsA(PropertyTypes.ObjectProperty) then return end
    local name = property:GetFName():ToString()
    found = read(name)
    if found then ventSetting = name end
  end)
  if not found then log("Couldn't tell which rune an anima vent gives.") end
  return found
end

-- Which ore a node gives, from a name such as BP_OreNode_Iron_Large_A1_C. Nil for other rocks, and for nodes that are hidden.
local function oreOf(node)
  if node.bHidden == true then return nil end
  local name = node:GetClass():GetFName():ToString()
  local kind = name:match("^BP_OreNode_(%a+)") or name:match("^BP_MiningRock_(%a+)")
  if not ORES[kind] then log("A rock that isn't shown: " .. name) end
  return ORES[kind]
end

local function lookFor(thing, at)
  local started = os.clock()
  local rows = {}
  for _, object in ipairs(FindAllOf(thing.class) or {}) do
    if valid(object) then
      local where = object:K2_GetActorLocation()
      local out = where.X < surface[1] or where.X > surface[2] or where.Y < surface[3] or where.Y > surface[4]
      if out and math.abs(where.X - at.X) < REACH and math.abs(where.Y - at.Y) < REACH then
        local gives = nil
        if thing.kind == "vent" then gives = ventRune(object) elseif thing.kind == "ore" then gives = oreOf(object) end
        if gives or thing.kind ~= "ore" then
          rows[#rows + 1] = string.format("%s %.0f %.0f %.0f", thing.kind .. (gives and "-" .. gives or ""), where.X, where.Y, where.Z)
        end
      end
    end
  end
  thing.rows = rows
  thing.from = { X = at.X, Y = at.Y }
  thing.time = os.time()
  local took = math.floor((os.clock() - started) * 1000)
  if took >= slowest + 5 then slowest = took; log("Looking for a " .. thing.kind .. " took " .. took .. " ms") end
  if #rows > 0 then log("Found in a dungeon: " .. thing.kind .. " (" .. thing.class .. ")") end
end

local function updateThings(at)
  for _, thing in ipairs(THINGS) do
    if not thing.failed and (not thing.from or os.time() - thing.time >= WAIT
      or math.abs(thing.from.X - at.X) + math.abs(thing.from.Y - at.Y) > WALK) then
      local ok, problem = pcall(lookFor, thing, at)
      if not ok then thing.failed = true; log("Looking for a " .. thing.kind .. " failed: " .. tostring(problem)) end
      break
    end
  end
  local lines = { string.format("at %.0f %.0f", at.X, at.Y) }
  local written = {}
  for _, thing in ipairs(THINGS) do
    -- Say nothing before each kind was looked for, or the overlay would take the others to be gone.
    if not thing.rows and not thing.failed then return end
    for _, row in ipairs(thing.rows or {}) do
      if not written[row] then written[row] = true; lines[#lines + 1] = row end
    end
  end
  local file = io.open(folder .. "things.txt", "w")
  if not file then return end
  file:write(table.concat(lines, "\n"), "\nend\n")
  file:close()
end

-- One step every half second: save the picture that was drawn in the last step, then have the next one drawn.
local function nextPicture(pawn, at)
  if drawn then
    local square, record, under = drawn.square, drawn.record, drawn.under
    drawn = nil
    savePicture(pawn, string.format("%d_%d_%d%s", square[1], square[2], record.z, under and "_under" or ""))
    if under then pending = { square, record }
    else
      local name = square[1] .. "_" .. square[2]
      taken[name] = taken[name] or {}
      if not record.taken then table.insert(taken[name], record) end
      record.again = not record.taken and below < EARLY and os.time() + AGAIN or nil
      record.taken = true
      log("Dungeon pictures are being taken.")
    end
  end
  if os.clock() < rest then return end
  local square, record, under
  if pending then
    square, record = pending[1], pending[2]
    pending = nil
  else
    square, record = nextSquare(at)
    if not square then return end
    record = record or { z = math.floor(at.Z + 0.5) }
    under = true
  end
  takePicture(square, pawn, record.z + (under and -UNDER or ABOVE))
  drawn = { square = square, record = record, under = under }
end

-- At other moments than the pictures, so that the game doesn't have to do both at once.
local function lookForThings(pawn)
  if surface and below >= 5 then updateThings(pawn:K2_GetActorLocation()) end
end

local function updateDungeon(pawn)
  readWanted()
  if not surface then return end
  local at = pawn:K2_GetActorLocation()
  local out = at.X < surface[1] or at.X > surface[2] or at.Y < surface[3] or at.Y > surface[4]
  local steady = math.abs(at.Z - lastZ) < 100 -- not falling
  lastZ = at.Z
  if not out then
    below = 0
    pending, drawn = nil, nil
    for _, thing in ipairs(THINGS) do thing.from, thing.rows = nil, nil end -- the next dungeon may be another one
    return
  end
  below = below + 1
  -- Give the dungeon a moment to load.
  if below < 5 or not steady then return end
  if below == 5 then
    readKept()
    local ok, problem = pcall(noteBackgrounds)
    if not ok then log("Couldn't look for the game's own dungeon map: " .. tostring(problem)) end
  end
  if gaveUp then return end
  local ok, problem = pcall(nextPicture, pawn, at)
  if not ok then
    gaveUp = true
    log("Dungeon pictures failed: " .. tostring(problem))
  end
end

-- ---- Lodestones ------------------------------------------------------------------
-- Writes lodestones.txt: "x y z" for each lodestone in the world, then "end". The overlay leaves out the ones that belong to the game.
-- The game keeps a list of them in its GameplayObjectRegistry, also of those too far away to be loaded. What an entry of that list
-- looks like wasn't known when this was written, so its place is searched for, and mod-log.txt says what was there.
-- If that finds nothing, the lodestones that are loaded are used, and remembered until the world changes.
local EVERY = 50           -- turns between two looks, so 5 seconds
local IN_SIGHT = 2500      -- game units. One this close to the player that isn't found any more was removed.
local GUESSES = { "Transform", "Location", "WorldTransform", "WorldLocation", "LodestoneTransform", "LodestoneLocation", "Position",
  "Translation", "Lodestone", "LodestoneActor", "LodestoneComponent", "Actor", "Component", "Items", "Entries" }

local registry = nil
local shownStones = nil    -- what lodestones.txt says
local seenStones = {}      -- "x y z" -> { X, Y, Z }, those found without the list
local stonesWorld = nil    -- the world those are in

local function writeStones(rows)
  local text = table.concat(rows, "\n") .. (#rows > 0 and "\n" or "") .. "end\n"
  if text == shownStones then return end
  local file = io.open(folder .. "lodestones.txt", "w")
  if not file then return end
  file:write(text)
  file:close()
  shownStones = text
end

-- Calls fn and gives what it returns, or nil if it fails.
local function try(fn, ...)
  local ok, value = pcall(fn, ...)
  if ok then return value end
  return nil
end

-- The numbers of a vector. A turn can have X, Y and Z too, but also has W.
local function asVector(value)
  local x, y, z = try(function() return value.X end), try(function() return value.Y end), try(function() return value.Z end)
  if type(x) ~= "number" or type(y) ~= "number" or type(z) ~= "number" then return nil end
  if type(try(function() return value.W end)) == "number" then return nil end
  if x == 0 and y == 0 then return nil end -- not filled in
  return { X = x, Y = y, Z = z }
end

-- Where a thing in the world, or the thing that a component belongs to, is.
local function placeOf(object)
  return try(function() return valid(object) and asVector(object:K2_GetActorLocation()) or nil end)
    or try(function()
      local owner = valid(object) and object:GetOwner()
      return valid(owner) and asVector(owner:K2_GetActorLocation()) or nil
    end)
end

-- The settings of a kind of struct: { { name, kind of struct if it is one } }, those that sound like a place first.
local function fieldsOf(struct)
  local fields = {}
  try(function()
    struct:ForEachProperty(function(property)
      local inner = try(function() return property:IsA(PropertyTypes.StructProperty) and property:GetStruct() or nil end)
      fields[#fields + 1] = { property:GetFName():ToString(), inner }
    end)
  end)
  local function rank(name)
    name = name:lower()
    return (name:find("location") or name:find("position") or name:find("transform") or name:find("translation")) and 0 or 1
  end
  table.sort(fields, function(a, b)
    if rank(a[1]) ~= rank(b[1]) then return rank(a[1]) < rank(b[1]) end
    return a[1] < b[1]
  end)
  return fields
end

-- Looks for a place in a value from the list, and in what that value holds.
local function findPlace(value, struct, depth)
  if type(value) ~= "userdata" then return nil end
  local place = asVector(value) or placeOf(value)
  if place or depth == 0 then return place end
  local fields = struct and fieldsOf(struct) or {}
  if #fields == 0 then
    for _, name in ipairs(GUESSES) do fields[#fields + 1] = { name } end
  end
  for _, field in ipairs(fields) do
    place = findPlace(try(function() return value[field[1]] end), field[2], depth - 1)
    if place then return place end
  end
  return nil
end

local function describeFields(struct)
  local names = {}
  for _, field in ipairs(struct and fieldsOf(struct) or {}) do names[#names + 1] = field[1] end
  return #names > 0 and table.concat(names, " ") or "unknown"
end

-- The places in the game's own list. Nil if it can't be read.
local function listedStones()
  if not valid(registry) then registry = FindFirstOf("GameplayObjectRegistry") end
  if not valid(registry) then log("Lodestones: the game's list wasn't found."); return nil end
  local lists = {}
  eachProperty(registry, function(property)
    local name = property:GetFName():ToString()
    if name:lower():find("lodestone") then lists[#lists + 1] = { name, property } end
  end)
  if #lists == 0 then log("Lodestones: the game's list has another name."); return nil end
  local places, count, unread = {}, 0, 0
  for _, entry in ipairs(lists) do
    local name, property = entry[1], entry[2]
    local struct = try(function() return property:GetInner():GetStruct() end) or try(function() return property:GetStruct() end)
    local array = registry[name]
    local read = pcall(function()
      array:ForEach(function(_, element)
        count = count + 1
        local place = findPlace(element:get(), struct, 3)
        if place then places[#places + 1] = place else unread = unread + 1 end
      end)
    end)
    log("Lodestones: " .. name .. (read and "" or " can't be gone through") .. ", each has: " .. describeFields(struct))
  end
  log("Lodestones: " .. count .. " in the game's list, " .. unread .. " without a place.")
  if count > 0 and #places == 0 then return nil end
  return places
end

-- The ones that are loaded, and those seen before in this world.
local function nearbyStones(pawn, at)
  local world = tostring(try(function() return pawn:GetWorld():GetAddress() end))
  if world ~= stonesWorld then stonesWorld = world; seenStones = {} end
  for key, place in pairs(seenStones) do
    if math.abs(place.X - at.X) < IN_SIGHT and math.abs(place.Y - at.Y) < IN_SIGHT then seenStones[key] = nil end
  end
  local places = {}
  for _, object in ipairs(FindAllOf("BP_BaseBuilding_Lodestone_C") or {}) do
    local place = placeOf(object)
    if place then seenStones[string.format("%.0f %.0f %.0f", place.X, place.Y, place.Z)] = place end
  end
  for _, place in pairs(seenStones) do places[#places + 1] = place end
  if #places > 0 then log("Lodestones: found one that is loaded.") end
  return places
end

local function updateStones(pawn)
  local listed = try(listedStones)
  if not listed or #listed == 0 then listed = nearbyStones(pawn, pawn:K2_GetActorLocation()) end
  local rows, written = {}, {}
  for _, place in ipairs(listed) do
    local row = string.format("%.0f %.0f %.0f", place.X, place.Y, place.Z)
    if not written[row] then written[row] = true; rows[#rows + 1] = row end
  end
  table.sort(rows)
  writeStones(rows)
end

writeStones({}) -- those from last time may be of another world

-- ---- Enemies ---------------------------------------------------------------------
-- Writes enemies.txt ten times a second: a number that goes up, then "id x y z name" for each living enemy the game has loaded near
-- the player, then "end". The overlay asks for it in enemies-wanted.txt: "on end" or "off end".
-- Finding them means going through everything in the game, so that happens every 2 seconds. In between only those found are followed.
local CREATURE = "DominionAICharacter" -- the game's own class that every creature comes from
-- Creatures that aren't shown, by what comes after BP_AI_ in their class name. The animals are those the wiki calls not aggressive.
local HARMLESS = { "^Chicken_Character", "^Cow_Character", "^Sheep_Character", "^BlueSheep_Character", "^Deer_Character",
  "^Kebbit_", "^Magpie_Character", "^GyrFalcon_Character", "^Vulture_Character", "^Raven_Character", "^MagicalRaven_Character",
  "^TrainingDummy_", "^tamed_", "^KalphiteFriend_" }
local LOOK = 2 -- seconds

local enemiesWanted = false
local enemies = {}      -- those that are followed: { id, name, object, dead }
local enemyIds = {}     -- address -> id, so that a dot stays the same one
local lastId = 0
local enemyPawn = nil   -- the player they were found for. Another one means another world, or a new life.
local nextLook = 0
local enemyCount = 0
local longestLook = 0   -- ms

local function writeEnemies(rows)
  local file = io.open(folder .. "enemies.txt", "w")
  if not file then return end
  enemyCount = enemyCount + 1
  file:write(enemyCount, "\n", table.concat(rows, "\n"), #rows > 0 and "\n" or "", "end\n")
  file:close()
end

local function readEnemiesWanted()
  local file = io.open(folder .. "enemies-wanted.txt", "r")
  local text = file and file:read("a") or ""
  if file then file:close() end
  if text:match("^on end") then enemiesWanted = true
  elseif enemiesWanted and (not file or text:match("^off end")) then
    enemiesWanted = false
    enemies, enemyIds, nextLook = {}, {}, 0
    writeEnemies({})
  end
end

-- What the game calls it on screen, or else something readable from its class name.
local function enemyName(object, kind)
  local name = try(function() return object:GetUserReadableName():ToString() end)
  if type(name) ~= "string" or not name:find("%S") then
    name = kind:gsub("_Character.*", ""):gsub("_", " "):gsub("(%l)(%u)", "%1 %2")
  end
  return (name:gsub("%s+", " "))
end

local function isDead(object)
  local dead = try(function() return object:GetAiHealthComponent():IsDead() end)
  if type(dead) ~= "boolean" then log("Enemies: couldn't tell whether one is dead."); return false end
  return dead
end

local function findEnemies()
  local started = os.clock()
  local found, ids = {}, {}
  for _, object in ipairs(FindAllOf(CREATURE) or {}) do
    try(function()
      if not valid(object) then return end
      local kind = object:GetClass():GetFName():ToString():gsub("^BP_AI_", ""):gsub("^BP_", ""):gsub("_C$", "")
      for _, pattern in ipairs(HARMLESS) do
        if kind:find(pattern) then log("Not shown as an enemy: " .. kind); return end
      end
      local address = object:GetAddress()
      local id = enemyIds[address]
      if not id then lastId = lastId + 1; id = lastId end
      ids[address] = id
      local name = enemyName(object, kind)
      found[#found + 1] = { id = id, name = name, object = object, dead = isDead(object) }
      log("Shown as an enemy: " .. kind .. ", " .. name)
    end)
  end
  enemies, enemyIds = found, ids
  local ms = (os.clock() - started) * 1000
  -- Slow computers look less often, so that this never takes more than about a fiftieth of the game's time.
  nextLook = os.clock() + math.max(LOOK, ms / 1000 * 50)
  if ms >= longestLook + 5 then
    longestLook = ms
    log(string.format("Looking for enemies took %.0f ms, with %d found", ms, #found))
  end
end

local function updateEnemies(pawn, checkDead)
  if not enemiesWanted then return end
  local address = pawn:GetAddress()
  if address ~= enemyPawn then enemyPawn = address; enemies, enemyIds, nextLook = {}, {}, 0 end
  if os.clock() >= nextLook then findEnemies() end
  local at = pawn:K2_GetActorLocation()
  local rows = {}
  for _, enemy in ipairs(enemies) do
    try(function()
      if not valid(enemy.object) or enemy.object.bHidden == true then return end
      if checkDead then enemy.dead = isDead(enemy.object) end
      if enemy.dead then return end
      local where = enemy.object:K2_GetActorLocation()
      if math.abs(where.X - at.X) > REACH or math.abs(where.Y - at.Y) > REACH then return end
      rows[#rows + 1] = string.format("%d %.0f %.0f %.0f %s", enemy.id, where.X, where.Y, where.Z, enemy.name)
    end)
  end
  writeEnemies(rows)
end

writeEnemies({})

-- ---- Loop ----------------------------------------------------------------------
local turn = 0

local function step()
  local controller = UEHelpers:GetPlayerController()
  if not valid(controller) then return end
  local pawn = controller.Pawn
  if not valid(pawn) then return end
  turn = turn + 1
  local ok, problem = pcall(writePosition, controller, pawn)
  if not ok then log("Position failed: " .. tostring(problem)) end
  ok, problem = pcall(updateIcons, pawn, turn % 5 == 0)
  if not ok then log("Icons failed: " .. tostring(problem)) end
  if turn % 10 == 1 then readEnemiesWanted() end
  ok, problem = pcall(updateEnemies, pawn, turn % 5 == 3)
  if not ok then log("Enemies failed: " .. tostring(problem)) end
  if turn % 5 == 2 then
    ok, problem = pcall(updateDungeon, pawn)
    if not ok then log("Dungeon failed: " .. tostring(problem)) end
  elseif turn % 10 == 6 then
    ok, problem = pcall(lookForThings, pawn)
    if not ok then log("Dungeon failed: " .. tostring(problem)) end
  elseif turn % EVERY == 24 then
    ok, problem = pcall(updateStones, pawn)
    if not ok then log("Lodestones failed: " .. tostring(problem)) end
  end
end

if LoopInGameThreadWithDelay then
  LoopInGameThreadWithDelay(100, function() pcall(step) end)
else
  -- Older UE4SS. Skip a turn if the game hasn't got to the last one yet, for example while loading.
  local busy = false
  LoopAsync(100, function()
    if not busy then
      busy = true
      ExecuteInGameThread(function()
        pcall(step)
        busy = false
      end)
    end
    return false -- keep going
  end)
end

RegisterKeyBind(Key.F9, { ModifierKey.CONTROL }, function()
  ExecuteInGameThread(function()
    local ok, problem = pcall(describeScreen)
    if not ok then log("Couldn't describe the screen: " .. tostring(problem)) end
  end)
end)

print("[DragonwildsOverlay] Sharing with the overlay.\n")
