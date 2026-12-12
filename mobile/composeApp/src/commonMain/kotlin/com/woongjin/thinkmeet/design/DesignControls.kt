package com.woongjin.thinkmeet.design

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius
import kotlin.math.roundToInt

// Small controls shared by the app shell, the home screens and the schedule screens (web: shell.css, home.css, schedule.css).

/** CSS-like text: line height and tracking follow the chosen size rather than the ambient style (web body: 1.5, -0.02em). */
@Composable
fun designText(size: TextUnit, weight: FontWeight = DesignWeight.Regular, lineHeight: TextUnit = size * 1.5f, tracking: Float = -.02f): TextStyle =
    LocalTextStyle.current.copy(fontSize = size, lineHeight = lineHeight, fontWeight = weight, letterSpacing = tracking.em)

/** Last syllable of the name on the soft avatar, as in the mockup (박서준 → 준). */
@Composable
fun InitialAvatar(name: String, size: Dp = 40.dp, modifier: Modifier = Modifier) {
    val font = (size.value * .42f).roundToInt().sp
    Box(modifier.size(size).background(Palette.AvatarSoft, CircleShape), contentAlignment = Alignment.Center) {
        Text(name.trim().takeLast(1), style = designText(font, DesignWeight.Bold, font), color = Brand)
    }
}

enum class ChipTone { Brand, Neutral, Success, Warning, Accent, OnBrand }
/** Web .chip sizes: the default, the phone media query, and the small chip beside card titles and rows. */
enum class ChipSize(internal val font: TextUnit, internal val horizontal: Dp, internal val vertical: Dp) {
    Regular(16.sp, 14.dp, 6.dp), Phone(13.sp, 11.dp, 4.dp), Small(14.sp, 10.dp, 3.dp)
}

@Composable
fun DesignChip(text: String, tone: ChipTone = ChipTone.Brand, modifier: Modifier = Modifier, size: ChipSize = ChipSize.Regular, icon: String? = null) {
    val (background, color) = when (tone) {
        ChipTone.Brand -> Palette.Selection to Brand
        ChipTone.Neutral -> Palette.NeutralChip to Palette.MutedAlt
        ChipTone.Success -> Palette.SuccessSurface to Palette.Success
        ChipTone.Warning -> Palette.WarningSurface to Palette.WarningText
        ChipTone.Accent -> Palette.BrandAccent to Ink
        ChipTone.OnBrand -> Palette.White.copy(alpha = .2f) to Palette.White
    }
    Row(modifier.background(background, CircleShape).padding(horizontal = size.horizontal, vertical = size.vertical),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        if (icon != null) DesignIcon(icon, Modifier.size(14.dp), color)
        Text(text, style = designText(size.font, DesignWeight.Bold), color = color, maxLines = 1, softWrap = false)
    }
}

/** Segmented choice (today / week / month). [fill] is the phone layout where the tabs share the full width. */
@Composable
fun <T> SegmentedTabs(options: List<Pair<T, String>>, selected: T, onSelect: (T) -> Unit, modifier: Modifier = Modifier, fill: Boolean = false) {
    Row(modifier.background(Canvas, RoundedCornerShape(Radius.R12)).padding(4.dp).selectableGroup(), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        options.forEach { (value, title) ->
            val on = value == selected
            val shape = RoundedCornerShape(Radius.R9)
            Box((if (fill) Modifier.weight(1f) else Modifier).height(38.dp)
                .then(if (on) Modifier.shadow(1.dp, shape).background(Palette.Surface, shape) else Modifier)
                .clip(shape).selectable(selected = on, role = Role.Tab, onClick = { onSelect(value) })
                .padding(horizontal = if (fill) 8.dp else 18.dp), contentAlignment = Alignment.Center) {
                Text(title, style = designText(if (fill) 15.sp else 16.sp, DesignWeight.Bold), color = if (on) Brand else Palette.MutedAlt, maxLines = 1, softWrap = false)
            }
        }
    }
}

/** Dimensions of a pill-shaped button. Screens define their own sizes (row, hero, navigation) from the web CSS. */
data class PillStyle(val height: Dp, val radius: Dp, val font: TextUnit, val padding: Dp, val icon: Dp = 20.dp, val gap: Dp = 6.dp) {
    companion object {
        /** Web .pill-button. */
        val Regular = PillStyle(54.dp, Radius.R16, 18.sp, 20.dp)
        /** Web .pill-button at layout.rootNavigationMobile and below. */
        val Compact = PillStyle(44.dp, Radius.R10, 15.sp, 14.dp, icon = 17.dp)
    }
}

/** Filled (brand) or [outline] button. [iconOnly] keeps the label for assistive technology only. */
@Composable
fun PillButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, style: PillStyle = PillStyle.Regular, outline: Boolean = false,
    enabled: Boolean = true, icon: String? = null, trailingIcon: String? = null, iconOnly: Boolean = false, description: String? = null,
    container: Color = if (outline) Palette.Surface else Brand, content: Color = if (outline) Brand else Palette.White,
    border: BorderStroke? = if (outline) BorderStroke(1.6.dp, Brand) else null,
) {
    val shape = RoundedCornerShape(style.radius)
    val label = description ?: text.takeIf { iconOnly }
    Row(modifier.height(style.height).alpha(if (enabled) 1f else .45f).clip(shape).background(container)
        .then(if (border != null) Modifier.border(border, shape) else Modifier)
        .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
        .then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier)
        .padding(horizontal = if (iconOnly) 0.dp else style.padding),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(style.gap, Alignment.CenterHorizontally)) {
        if (icon != null) DesignIcon(icon, Modifier.size(style.icon), content)
        if (!iconOnly) Text(text, style = designText(style.font, DesignWeight.Bold), color = content, maxLines = 1, softWrap = false)
        if (trailingIcon != null) DesignIcon(trailingIcon, Modifier.size(style.icon), content)
    }
}

/** Web .menu-item: a row of the student drawer and the teacher profile menu. */
@Composable
fun MenuItemRow(icon: String, label: String, onClick: () -> Unit, modifier: Modifier = Modifier,
    active: Boolean = false, quiet: Boolean = false, danger: Boolean = false, enabled: Boolean = true) {
    val color = when { active -> Brand; danger -> Palette.Danger; quiet -> Palette.MutedAlt; else -> Ink }
    Row(modifier.fillMaxWidth().heightIn(min = 48.dp).alpha(if (enabled) 1f else .45f).clip(RoundedCornerShape(Radius.R12))
        .background(if (active) Palette.Selection else Color.Transparent)
        .clickable(enabled = enabled, role = Role.Button, onClick = onClick).semantics { selected = active }
        .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically) {
        DesignIcon(icon, Modifier.size(if (quiet) 20.dp else 22.dp), color)
        Text(label, Modifier.padding(start = 14.dp), style = designText(if (quiet) 15.sp else 16.sp, if (active || danger) DesignWeight.Bold else DesignWeight.Medium),
            color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Background of a chosen option or an active row: the brand colour at 3% on white (web: color-mix(accent 3%, white)). */
val SelectedTint: Color = lerp(Palette.White, Brand, .03f)

/** Web .picker-field: shows the chosen date or time in the product's format and opens the device picker on press. */
@Composable
fun PickerField(text: String, icon: String, label: String, onClick: () -> Unit, modifier: Modifier = Modifier, invalid: Boolean = false, height: Dp = 50.dp) {
    val shape = RoundedCornerShape(Radius.R14)
    Row(modifier.height(height).clip(shape).background(Canvas).border(1.5.dp, if (invalid) Palette.Danger else Palette.Line, shape)
        .clickable(role = Role.Button, onClick = onClick).semantics { contentDescription = label }.padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        DesignIcon(icon, Modifier.size(20.dp), Brand)
        Text(text, Modifier.weight(1f), style = designText(17.sp, DesignWeight.Bold), color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text("▾", style = designText(14.sp, DesignWeight.Bold), color = Brand)
    }
}

/** Web .radio-dot: a ring that fills with the brand colour when chosen. */
@Composable
fun RadioDot(selected: Boolean, modifier: Modifier = Modifier) {
    Box(modifier.size(20.dp).border(if (selected) 6.dp else 2.dp, if (selected) Brand else Palette.DisabledText, CircleShape))
}

/** Outlined radio row (web .period-option, .scope-options button): the dot, then [content]. Put the rows in a selectableGroup. */
@Composable
fun RadioOptionRow(selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true,
    padding: PaddingValues = PaddingValues(horizontal = 14.dp, vertical = 12.dp), gap: Dp = 12.dp, content: @Composable RowScope.() -> Unit) {
    val shape = RoundedCornerShape(Radius.R14)
    Row(modifier.fillMaxWidth().alpha(if (enabled) 1f else .6f).clip(shape).background(if (selected) SelectedTint else Palette.Surface)
        .border(1.5.dp, if (selected) Brand else Palette.Line, shape)
        .selectable(selected = selected, enabled = enabled, role = Role.RadioButton, onClick = onClick).padding(padding),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(gap)) {
        RadioDot(selected)
        content()
    }
}

/** Web .toggle: the on/off switch. [label] names it for assistive technology. */
@Composable
fun DesignToggle(checked: Boolean, onChange: (Boolean) -> Unit, label: String, modifier: Modifier = Modifier, enabled: Boolean = true) {
    val thumb by animateDpAsState(if (checked) 30.dp else 4.dp, tween(180))
    Box(modifier.size(60.dp, 34.dp).alpha(if (enabled) 1f else .45f).clip(CircleShape).background(if (checked) Brand else Palette.DisabledText)
        .toggleable(value = checked, enabled = enabled, role = Role.Switch, onValueChange = onChange).semantics { contentDescription = label }) {
        Box(Modifier.offset(x = thumb, y = 4.dp).size(26.dp).shadow(1.dp, CircleShape).background(Palette.White, CircleShape))
    }
}

/** Web .week-stepper: a number with − and + that stays inside [range]. */
@Composable
fun NumberStepper(value: Int, range: IntRange, onChange: (Int) -> Unit, lessLabel: String, moreLabel: String, modifier: Modifier = Modifier) {
    val shape = RoundedCornerShape(Radius.R12)
    Row(modifier.clip(shape).background(Palette.Surface).border(1.5.dp, Palette.Line, shape), verticalAlignment = Alignment.CenterVertically) {
        StepButton("−", lessLabel, value - 1 in range) { onChange(value - 1) }
        Text(value.toString(), Modifier.width(44.dp), style = designText(19.sp, DesignWeight.Bold), color = Ink, textAlign = TextAlign.Center)
        StepButton("+", moreLabel, value + 1 in range) { onChange(value + 1) }
    }
}

@Composable
private fun StepButton(sign: String, label: String, enabled: Boolean, onClick: () -> Unit) {
    Box(Modifier.size(36.dp, 40.dp).background(Canvas).clickable(enabled = enabled, role = Role.Button, onClick = onClick).semantics { contentDescription = label },
        contentAlignment = Alignment.Center) {
        Text(sign, Modifier.alpha(if (enabled) 1f else .45f), style = designText(20.sp, DesignWeight.Bold, 20.sp), color = Brand)
    }
}
