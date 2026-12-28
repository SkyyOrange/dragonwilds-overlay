-- Version 3
-- (Raise that number with every change. The overlay replaces a lower one in the game's folder.)
-- The game's side of Dragonwilds Overlay. Ten times a second it writes where your character is,
-- and it puts the markers chosen in the overlay on the game's own map.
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
  WBP_Building_MainPanel_C = "build", WBP_Panel_Building_C = "build",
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
  if on.build or on.chest or on.craft then return "menu", on end
  if on.map then return "map", on end
  if on.items and on.gear and on.compass then return "inventory", on end
  return "menu", on
end

local since = 0 -- how many turns a menu has been open

local function whichMenu()
  since = since + 1
  if not parts then findParts() end
  local screen, on = lookAtParts()
  -- The game may only make a screen when it's first opened.
  if (not screen or screen == "menu") and since == 4 then
    findParts()
    screen, on = lookAtParts()
  end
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
