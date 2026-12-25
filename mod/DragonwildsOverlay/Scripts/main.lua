-- Tells Dragonwilds Overlay where your character is, by writing one line to
-- %LOCALAPPDATA%\DragonwildsOverlay\position.txt ten times a second.
-- It only reads your own position. It changes nothing in the game and sends nothing anywhere.
local UEHelpers = require("UEHelpers")

local folder = os.getenv("LOCALAPPDATA")
if not folder then
  print("[DragonwildsOverlay] No LOCALAPPDATA folder, so the position can't be shared.\n")
  return
end
local path = folder .. "\\DragonwildsOverlay\\position.txt"
local count = 0
local busy = false

local function write()
  local controller = UEHelpers:GetPlayerController()
  if not controller or not controller:IsValid() then return end
  local pawn = controller.Pawn
  if not pawn or not pawn:IsValid() then return end
  local at = pawn:K2_GetActorLocation()
  local facing = pawn:K2_GetActorRotation()
  -- Opened each time so the overlay can read it in between. Fails quietly if the overlay has never run.
  local file = io.open(path, "w")
  if not file then return end
  count = count + 1
  file:write(string.format("%.1f %.1f %.1f %.1f %d end\n", at.X, at.Y, at.Z, facing.Yaw, count))
  file:close()
end

LoopAsync(100, function()
  -- Skip a turn if the game hasn't got to the last one yet, for example on a loading screen.
  if not busy then
    busy = true
    ExecuteInGameThread(function()
      pcall(write)
      busy = false
    end)
  end
  return false -- keep going
end)

print("[DragonwildsOverlay] Sharing your position with the overlay.\n")
