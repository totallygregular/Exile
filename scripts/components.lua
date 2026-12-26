-- The calling process has already saved the original PoB output. Inspect other
-- parts of this gem in memory, never enabling a condition or editing the loadout.
local function inspectParts(file)
    local tab = build.calcsTab
    local group = build.skillsTab.socketGroupList[build.mainSocketGroup]
    local primary = tab.mainEnv.player.mainSkill.activeEffect
    local gem = primary.srcInstance
    if not gem or not primary.statSet then return end
    local keys = {
        "AverageDamage", "Speed", "TotalDPS", "TotalDotDPS", "CombinedDPS",
        "TotalDot", "TotalPoisonDPS", "TotalIgniteDPS", "TotalBleedDPS",
        "PoisonDPS", "IgniteDPS", "BleedDPS", "CausticGroundDPS", "BurningGroundDPS", "DecayDPS",
        "ProjectileCount", "HitSpeed", "DpsMultiplier", "Duration",
        "TriggerTime", "TriggerRate", "TotalEHP",
        "MissingFireResist", "MissingColdResist", "MissingLightningResist",
        "ManaCost", "ManaRegenRecovery", "ManaUnreserved", "ManaPerSecondCost",
        "Spirit", "SpiritUnreserved", "Life", "LifeUnreserved", "ActiveTotemLimit", "TotemDuration",
        "LifeCost", "Cooldown", "BoltCount", "EffectiveBoltCount", "FiringRate", "ReloadTime",
    }
    local function clean(value)
        return (tostring(value or ""):gsub("[\r\n\t]", " "))
    end
    local out = assert(io.open(file .. ".parts", "wb"))
    local function record(kind, player)
        local skill = player.mainSkill
        local effect = skill.activeEffect
        local definition = effect.grantedEffect
        local set = definition.statSets[effect.statSet.index]
        out:write(kind, "\t", clean(definition.id), "\t", clean(set.label or definition.name))
        for _, key in ipairs(keys) do
            local value = player.output[key]
            if type(value) == "number" then
                out:write("\t", key, "=", tostring(value))
            end
        end
        if definition.skillTypes[SkillType.TotemsAreBallistae] and skill.skillData then
            local reserved = skill.skillData.SpiritReservedBase
            if type(reserved) == "number" then out:write("\tPlacementSpirit=", tostring(reserved)) end
        end
        if skill.skillData and skill.skillData.showAverage then out:write("\tAverageOnly=1") end
        out:write("\n")
    end
    record("primary", tab.mainEnv.player)
    local details = io.open(file .. ".detail", "rb")
    if details then
        details:close()
        local count = 0
        for i, skill in ipairs(group.displaySkillList or {}) do
            local effect = skill.activeEffect
            local def = effect.grantedEffect
            if effect.srcInstance == gem and not def.skillTypes[SkillType.CrossbowAmmoSkill] then
                for index in ipairs(def.statSets) do
                    if count >= 7 then break end
                    if def.id ~= primary.grantedEffect.id or index ~= primary.statSet.index then
                        count = count + 1
                        local ok = pcall(function()
                            group.mainActiveSkill = i
                            gem.statSet[def.id] = index
                            wipeGlobalCache()
                            local env = tab.calcs.buildOutput(build, "MAIN")
                            local measured = env.player.mainSkill.activeEffect
                            if measured.grantedEffect.id ~= def.id or measured.statSet.index ~= index then return end
                            local kind = def.id == primary.grantedEffect.id and "part" or "linked"
                            if def.skillTypes[SkillType.Triggered] then kind = "trigger" end
                            record(kind, env.player)
                        end)
                        if not ok then break end
                    end
                end
            end
        end
    end
    out:close()
end
