local requested = {}
local fluidQueries = 0
local essentiaQueries = 0
local craftableQueries = 0
local dropName = "ae2fc:fluid_drop"
local recipes
local cpus = {}
local essentiaStacks = {
    {name = "aer", label = "Aer", amount = 64, size = 64, isCraftable = true},
}

local function matches(stack, filter)
    for key, value in pairs(filter or {}) do
        if stack[key] ~= value then return false end
    end
    return true
end

local function status()
    return {
        hasFailed = function() return false end,
        isComputing = function() return false end,
        isDone = function() return true end,
        isCanceled = function() return false end,
    }
end

local function craftable(stack)
    return {
        getStack = function() return stack end,
        request = function(amount, prioritizePower, cpuName)
            requested.stack = stack
            requested.amount = amount
            requested.prioritizePower = prioritizePower
            requested.cpuName = cpuName
            return status()
        end,
    }
end

recipes = {
    craftable({name = "minecraft:stone", label = "Stone", damage = 0, size = 0}),
    craftable({name = "water", label = "Water", amount = 0, size = 0}),
    craftable({name = dropName, label = "Water Drop", damage = 0, size = 0}),
    craftable({name = dropName, label = "Lava Drop", damage = 0, size = 0}),
    craftable({name = "aer", label = "Aer", amount = 0, size = 0}),
}

local me = {
    getItemsInNetwork = function(filter)
        local stack = {name = "minecraft:stone", label = "Stone", damage = 0, size = 64, isCraftable = true}
        return matches(stack, filter) and {stack} or {}
    end,
    getFluidsInNetwork = function()
        fluidQueries = fluidQueries + 1
        return {{name = "water", label = "Water", amount = 1000, size = 1000, isCraftable = true}}
    end,
    getEssentiaInNetwork = function(filter)
        essentiaQueries = essentiaQueries + 1
        local name = filter
        if type(filter) == "table" then name = filter.name end
        local result = {}
        for _, stack in ipairs(essentiaStacks) do
            if name == nil or stack.name == name then table.insert(result, stack) end
        end
        return result
    end,
    getCraftable = function(details, stackType)
        craftableQueries = craftableQueries + 1
        requested.details = details
        requested.stackType = stackType
        if stackType == "essentia" then
            -- 与 AE 一致：未知要素名会抛异常，由调用方 pcall 处理。
            if details.name == "aer" then
                return craftable({name = "aer", label = "Aer", amount = 0, size = 0})
            end
            error("aspect not found")
        end
        if stackType == "fluid" then
            if details.name == "invalid:fluid" then
                error("Invalid fluid name: " .. details.name)
            end
            return craftable({name = details.name, label = "Water", amount = 0, size = 0})
        end
        -- Like the typed parser, ignore label and select the first matching variant.
        if details.name == dropName then return recipes[3] end
        return craftable({name = details.name, label = "Stone", damage = details.damage, size = 0})
    end,
    getCraftables = function(filter)
        local result = {}
        for _, recipe in ipairs(recipes) do
            if matches(recipe.getStack(), filter) then table.insert(result, recipe) end
        end
        return result
    end,
    getCpus = function() return cpus end,
}

package.preload.component = function()
    return {
        proxy = function() return me end,
        isAvailable = function() return false end,
    }
end
package.preload.env = function() return {aeAddress = "test"} end
package.preload["lib.base64"] = function() return {encode = function(value) return "base64:" .. value end} end

dofile("client/plugins/ae.lua")

local all = ae.getAllItems().data
assert(#all == 3, "items, native fluids and essentia should be returned together")
assert(all[1].stackType == "item")
assert(all[2].stackType == "fluid")
assert(all[3].stackType == "essentia" and all[3].name == "aer")

local simple = ae.getAllSilempleItems().data
assert(#simple == 3)
assert(simple[2].name == "water" and simple[2].stackType == "fluid")
assert(simple[3].name == "aer" and simple[3].stackType == "essentia")

for _, query in ipairs({ae.getAllItems, ae.getAllSilempleItems}) do
    local before = fluidQueries
    local beforeEssentia = essentiaQueries
    local filtered = query({name = "minecraft:stone"}).data
    assert(#filtered == 1 and filtered[1].stackType == "item")
    assert(#query({name = "missing:item"}).data == 0)
    assert(#query({}).data == 1, "an explicit item filter should return only items")
    assert(fluidQueries == before, "filtered item queries must not fetch native fluids")
    assert(essentiaQueries == beforeEssentia, "filtered item queries must not fetch essentia")
end

local itemResult = ae.requestItem("minecraft:stone", 0, 12)
assert(itemResult.message == "success")
assert(requested.stackType == "item" and requested.details.damage == 0)
assert(itemResult.data.stack.stackType == "item")

local dropResult = ae.requestItem(dropName, 0, 500, nil, "Lava Drop")
assert(dropResult.message == "success")
assert(requested.stack.label == "Lava Drop" and requested.amount == 500)
assert(dropResult.data.stack.stackType == "item")
local lastRequested = requested.stack
assert(ae.requestItem(dropName, 0, 500, nil, "Missing Drop").message == "没有找到指定的合成配方")
assert(ae.requestItem(dropName, 1, 500, nil, "Lava Drop").message == "没有找到指定的合成配方")
assert(ae.requestItem("missing:item", 0, 500, nil, "Lava Drop").message == "没有找到指定的合成配方")
assert(requested.stack == lastRequested, "unmatched labels must not request another variant")

cpus = {{name = "Main CPU", busy = true}}
assert(ae.requestItem(dropName, 0, 500, "Main CPU", "Lava Drop").message == "CPU 正忙")
assert(requested.stack == lastRequested)
cpus[1].busy = false
assert(ae.requestItem(dropName, 0, 500, "Main CPU", "Lava Drop").message == "success")
assert(requested.cpuName == "Main CPU" and requested.stack.label == "Lava Drop")
cpus = {}

local fluidResult = ae.requestFluid("water", 4000, "Main CPU")
assert(fluidResult.message == "CPU不存在", "named CPU validation should still be enforced")

local fluidAutoResult = ae.requestFluid("water", 4000)
assert(fluidAutoResult.message == "success")
assert(requested.stackType == "fluid" and requested.amount == 4000)
assert(fluidAutoResult.data.stack.stackType == "fluid")

-- 流体参数边界：无效名称和查询异常都应返回友好结果而不是抛错。
assert(ae.requestFluid(nil, 1000).message == "流体信息为空")
assert(ae.requestFluid("", 1000).message == "流体名称无效")
local invalidResult = ae.requestFluid("invalid:fluid", 1000)
assert(invalidResult.message:find("查询合成配方失败", 1, true), "invalid fluid lookups must not raise")
assert(invalidResult.message:find("Invalid fluid name", 1, true), "underlying query error should be preserved")

for _, badAmount in ipairs({0, -1, 1.5}) do
    assert(ae.requestFluid("water", badAmount).message == "流体数量必须是正整数（单位 mB）")
end
assert(ae.requestItem("minecraft:stone", 0, 0).message == "物品数量必须大于 0")
assert(ae.requestFluid("water", "4000").message == "success", "numeric strings are still accepted")

local essentiaList = ae.getAllEssentia()
assert(essentiaList.message == "success" and #essentiaList.data == 1)
assert(essentiaList.data[1].name == "aer" and essentiaList.data[1].stackType == "essentia")
assert(#ae.getAllEssentia("aer").data == 1)
assert(#ae.getAllEssentia("ignis").data == 0)

local essentiaResult = ae.requestEssentia("aer", 8)
assert(essentiaResult.message == "success", "essentia should be requestable")
assert(requested.stackType == "essentia" and requested.amount == 8)
assert(essentiaResult.data.stack.stackType == "essentia")
assert(ae.requestEssentia("", 8).message == "源质信息为空")
local badEssentia = ae.requestEssentia("missing", 8)
-- 合并流体校验后，无效要素由 requestStack 统一返回“查询合成配方失败”；保留旧包装文案的兼容断言
assert(string.find(badEssentia.message, "查询合成配方失败", 1, true)
    or string.find(badEssentia.message, "源质下单失败", 1, true),
    "invalid aspect names should produce a readable error instead of crashing")

local beforeCraftableQueries = craftableQueries
local craftables = ae.getAllCraftables().data
assert(#craftables == 5)
assert(craftables[1].stackType == "item")
assert(craftables[2].stackType == "fluid")
assert(craftables[5].name == "aer" and craftables[5].stackType == "essentia")
-- 分类只应查一次源质名单，不能对每个条目单独 getCraftable（否则会卡住数分钟）
assert(craftableQueries == beforeCraftableQueries, "getAllCraftables must not probe getCraftable per entry")

print("test_ae.lua: ok")
