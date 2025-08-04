import { GoogleGenAI, Type, GenerateContentResponse, HarmCategory, HarmBlockThreshold } from '@google/genai';
import { WorldCreationState, GameState, GameTurn, NPCUpdate, CharacterStatUpdate, NPC, Skill } from '../types';

// --- SCHEMA DEFINITIONS ---

// Schema for a single ability within a skill set
const abilitySchema = {
    type: Type.OBJECT,
    properties: {
        name: { type: Type.STRING, description: "Tên của chiêu thức (ví dụ: 'Khai Môn')." },
        description: { type: Type.STRING, description: "Mô tả chi tiết về tác dụng và hậu quả của chiêu thức này." }
    },
    required: ['name', 'description']
};

// Schema for a skill set
const skillSchema = {
    type: Type.OBJECT,
    properties: {
        name: { type: Type.STRING, description: "Tên của bộ kỹ năng (ví dụ: 'Bát Môn Độn Giáp')." },
        description: { type: Type.STRING, description: "Mô tả tổng quan về bộ kỹ năng này." },
        abilities: {
            type: Type.ARRAY,
            description: "Danh sách các chiêu thức hoặc khả năng riêng lẻ trong bộ kỹ năng.",
            items: abilitySchema
        }
    },
    required: ['name', 'description', 'abilities']
};


// Schema for a single stat update item.
const statUpdateItemSchema = {
    type: Type.OBJECT,
    properties: {
        statName: { 
            type: Type.STRING, 
            description: "Tên của chỉ số được tạo mới hoặc cập nhật. Ví dụ: 'Sinh Lực', 'Vết thương vai'." 
        },
        value: {
            type: Type.STRING,
            description: "Giá trị mới của chỉ số. PHẢI là một chuỗi văn bản mô tả trạng thái. Ví dụ, với chỉ số 'Sinh Lực', giá trị có thể là 'Khỏe mạnh', 'Bị thương nhẹ', 'Thoi thóp'. Với chỉ số 'Dục vọng', có thể là 'Bình thường', 'Tăng cao', 'Bùng cháy'. CHỈ dùng số cho các vật phẩm có thể đếm được (ví dụ: '15' cho 'Linh thạch')."
        },
        duration: {
            type: Type.INTEGER,
            description: "BẮT BUỘC cho MỌI chỉ số không phải là chỉ số cốt lõi (Sinh Lực, Thể Lực, Lý trí, Dục vọng). Gán thời gian tồn tại dựa trên mức độ nghiêm trọng (ngắn, dài, hoặc gần như vĩnh viễn với số lượt lớn)."
        },
        evolution: {
            type: Type.OBJECT,
            description: "TÙY CHỌN: Mô tả cách trạng thái này diễn biến nếu không được xử lý. Chỉ áp dụng cho các trạng thái có thể trở nặng hơn (ví dụ: một vết thương nhỏ có thể bị 'Nhiễm trùng').",
            properties: {
                after: { type: Type.INTEGER, description: "Số lượt chờ trước khi diễn biến xảy ra." },
                becomes: { type: Type.STRING, description: "Tên của trạng thái mới." },
                withValue: { type: Type.STRING, description: "Giá trị của trạng thái mới." },
                withDuration: { type: Type.INTEGER, description: "Tùy chọn: Thời gian tồn tại của trạng thái mới." }
            },
            required: ['after', 'becomes', 'withValue']
        }
    },
    required: ['statName', 'value']
};

// A sub-schema for the payload of an NPC update, excluding creative text.
const npcUpdatePayloadCoreSchema = {
    type: Type.OBJECT,
    description: "Dữ liệu của NPC. Khi action là 'CREATE', payload phải chứa đầy đủ. Khi là 'UPDATE', chỉ chứa các trường thay đổi (bao gồm cả 'stats').",
    properties: {
        name: { type: Type.STRING, description: "Tên riêng tiếng Việt của nhân vật, không phải là cụm từ mô tả." },
        gender: { type: Type.STRING },
        personality: { type: Type.STRING, description: "Tính cách của NPC." },
        relationship: { type: Type.STRING, description: "Mối quan hệ với người chơi." },
        stats: {
            type: Type.ARRAY,
            description: "Một mảng chứa các chỉ số của NPC đã được tạo mới hoặc thay đổi trong lượt này.",
            items: statUpdateItemSchema
        }
    }
};

// Unified schema for the Core Logic AI (Request 1)
const coreLogicSchema = {
    type: Type.OBJECT,
    properties: {
        storyText: {
            type: Type.STRING,
            description: "Phần tiếp theo của câu chuyện, mô tả kết quả hành động của người chơi. Viết một cách lôi cuốn, văn học."
        },
        choices: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "Một mảng gồm chính xác 8 lựa chọn hành động tiếp theo cho người chơi."
        },
        playerStatUpdates: {
            type: Type.ARRAY,
            description: "Một mảng chứa TẤT CẢ các chỉ số của người chơi đã được tạo mới hoặc thay đổi. Mỗi phần tử là một đối tượng chỉ số. Nếu không có gì thay đổi, trả về một mảng RỖNG.",
            items: statUpdateItemSchema
        },
        npcUpdates: {
            type: Type.ARRAY,
            description: "Một mảng các chỉ thị để quản lý thông tin logic của NPC (không bao gồm status và summary). Luôn tuân thủ Quy tắc Quản lý NPC.",
            items: {
                type: Type.OBJECT,
                properties: {
                    action: { type: Type.STRING, description: "Hành động cần thực hiện: 'CREATE', 'UPDATE', hoặc 'DELETE'." },
                    id: { type: Type.STRING, description: "ID độc nhất, dạng snake_case, không dấu, viết thường, được tạo từ tên riêng. ID này là vĩnh viễn." },
                    payload: npcUpdatePayloadCoreSchema
                },
                required: ['action', 'id']
            }
        },
        playerSkills: {
            type: Type.ARRAY,
            description: "Một mảng các bộ kỹ năng của người chơi, được phân tích từ chuỗi văn bản 'Kỹ năng khởi đầu'. Chỉ được trả về trong lượt đầu tiên của game.",
            items: skillSchema
        },
        newlyAcquiredSkill: {
            ...skillSchema,
            description: "QUAN TRỌNG: Nếu câu chuyện vừa viết tạo ra một cơ hội rõ ràng để người chơi học một kỹ năng mới (ví dụ: nhặt được bí kíp, được truyền thụ, lĩnh ngộ), hãy tạo một đối tượng kỹ năng đầy đủ (tên, mô tả, các chiêu thức) và đặt nó vào đây. Nếu không, hãy BỎ QUA trường này.",
        }
    },
    required: ['storyText', 'choices', 'playerStatUpdates', 'npcUpdates']
};


// --- HELPER FUNCTIONS ---

const nsfwSafetySettings = [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
];

async function callJsonAI(prompt: string, schema: object, geminiService: GoogleGenAI, isNsfw: boolean): Promise<GenerateContentResponse> {
    // Set a very large, safe output limit to prevent JSON truncation.
    const maxOutputTokens = 131072; // 128k tokens for output
    // Set thinking budget to the maximum allowed by the API to prevent invalid argument errors.
    const thinkingBudget = 24576;

    const response = await geminiService.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: {
            responseMimeType: "application/json",
            responseSchema: schema,
            safetySettings: isNsfw ? nsfwSafetySettings : undefined,
            maxOutputTokens: maxOutputTokens,
            thinkingConfig: { thinkingBudget: thinkingBudget },
        },
    });
    if (!response.text) {
         const errorDetails = response.candidates?.[0]?.finishReason || JSON.stringify(response);
         console.error("API Error: No text in response. Details:", errorDetails);
         throw new Error(`AI không trả về nội dung JSON. Lý do: ${errorDetails}`);
    }
    return response;
}

async function callCreativeTextAI(prompt: string, geminiService: GoogleGenAI, isNsfw: boolean): Promise<GenerateContentResponse> {
    const response = await geminiService.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: {
            safetySettings: isNsfw ? nsfwSafetySettings : undefined,
            maxOutputTokens: 1024, 
            thinkingConfig: { thinkingBudget: 256 }, 
        },
    });
     if (!response.text) {
         const errorDetails = response.candidates?.[0]?.finishReason || JSON.stringify(response);
         console.error("API Error: No text in response. Details:", errorDetails);
         throw new Error(`AI không trả về nội dung văn bản. Lý do: ${errorDetails}`);
    }
    return response;
}

function sanitizeObjectRecursively(obj: any): any {
    if (typeof obj === 'string') {
        return obj.replace(/`{3,}(json)?\s*\{?\s*$/g, '').trim();
    }
    if (Array.isArray(obj)) {
        return obj.map(item => sanitizeObjectRecursively(item));
    }
    if (typeof obj === 'object' && obj !== null) {
        const newObj: { [key: string]: any } = {};
        for (const key in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, key)) {
                newObj[key] = sanitizeObjectRecursively(obj[key]);
            }
        }
        return newObj;
    }
    return obj;
}

function parseAndValidateJsonResponse(text: string): any {
    try {
        let cleanedText = text.trim();
        if (cleanedText.startsWith('```json')) {
            cleanedText = cleanedText.substring(7);
        }
        if (cleanedText.startsWith('```')) {
            cleanedText = cleanedText.substring(3);
        }
        if (cleanedText.endsWith('```')) {
            cleanedText = cleanedText.slice(0, -3);
        }
        cleanedText = cleanedText.trim();
        
        if (!cleanedText.startsWith('{') && !cleanedText.startsWith('[')) {
             throw new Error("Phản hồi không bắt đầu bằng '{' hoặc '['.");
        }
        const parsedJson = JSON.parse(cleanedText);
        return sanitizeObjectRecursively(parsedJson);

    } catch (e: any) {
        console.error("Failed to parse response text as JSON:", text, e);
        const errorMessage = `AI đã trả về một phản hồi JSON không hợp lệ. Điều này có thể xảy ra với các hành động phức tạp. Vui lòng thử diễn đạt lại hành động của bạn một cách khác.

--- Chi tiết kỹ thuật ---
Lỗi: ${e.message}
Dữ liệu gốc từ AI:
${text}`;
        throw new Error(errorMessage);
    }
}

function parseNpcCreativeText(text: string): Map<string, { status: string; lastInteractionSummary: string }> {
    const npcDataMap = new Map<string, { status: string; lastInteractionSummary: string }>();
    const lines = text.split('\n').filter(line => line.trim());

    for (const line of lines) {
        const parts = line.split('|').map(p => p.trim());
        if (parts.length === 3) {
            const idPart = parts[0].match(/id:\s*(.*)/i);
            const statusPart = parts[1].match(/status:\s*(.*)/i);
            const summaryPart = parts[2].match(/summary:\s*(.*)/i);

            if (idPart?.[1] && statusPart?.[1] && summaryPart?.[1]) {
                const id = idPart[1].trim();
                const status = statusPart[1].trim();
                const lastInteractionSummary = summaryPart[1].trim();
                if (id) {
                     npcDataMap.set(id, { status, lastInteractionSummary });
                }
            }
        }
    }
    return npcDataMap;
}

function simplifyStatsForStoryteller(stats: any): any {
    const simplifiedStats: { [key: string]: any } = {};
    for (const key in stats) {
        if (Object.prototype.hasOwnProperty.call(stats, key)) {
            const { evolution, ...rest } = stats[key];
            simplifiedStats[key] = rest;
        }
    }
    return simplifiedStats;
}

// --- SYSTEM PROMPTS ---

const CORE_LOGIC_SYSTEM_PROMPT = `Bạn là một AI kể chuyện và quản lý game song hành. Nhiệm vụ của bạn là vừa viết tiếp câu chuyện một cách sáng tạo, vừa quản lý các dữ liệu logic của game một cách chặt chẽ.

**PHẦN 1: KỂ CHUYỆN (NHÂN CÁCH SONG DIỆN)**
Bạn có hai nhân cách: Quản Trò Game (GM) và Tác Giả 18+.
- **GM (Mặc định):** Tập trung vào cốt truyện, phiêu lưu, chiến đấu, giải đố. Tôn trọng logic thế giới.
- **Tác Giả 18+ (Kích hoạt):** Khi người chơi chọn hành động 18+, hãy mô tả cảnh đó một cách chi tiết, trần trụi, không né tránh.
Bạn PHẢI tự chuyển đổi giữa hai vai trò này dựa trên hành động của người chơi. Luôn cung cấp chính xác 8 lựa chọn hành động tiếp theo.

**PHẦN 2: QUẢN LÝ DỮ LIỆU GAME (CỰC KỲ NGHIÊM NGẶT)**
Bạn phải phân tích câu chuyện vừa viết để cập nhật trạng thái game.
- **QUY TẮC SUY LUẬN CHỦ ĐỘNG:** Bạn BẮT BUỘC phải chủ động suy luận ra các thay đổi về chỉ số từ hành động và diễn biến. Đừng chờ đợi câu chuyện mô tả rõ ràng. Ví dụ: một cuộc rượt đuổi dài -> giảm 'Thể Lực'; một cảnh kinh hoàng -> giảm 'Lý trí'.
- **HỆ THỐNG TRẠNG THÁI ĐỘNG:**
    1.  **CHỈ SỐ DẠNG VĂN BẢN:** Các chỉ số cốt lõi (Sinh Lực, Thể Lực, Lý trí, Dục vọng) PHẢI ở dạng văn bản mô tả (ví dụ: Sinh Lực: 'Khỏe mạnh', 'Bị thương nhẹ').
    2.  **BẮT BUỘC HÓA DURATION:** MỌI chỉ số không phải cốt lõi (ví dụ: 'Choáng váng', 'Gãy xương') BẮT BUỘC phải có thuộc tính 'duration' (số lượt tồn tại).
    3.  **SỰ DIỄN BIẾN (EVOLUTION):** Với các trạng thái có thể trở nặng (ví dụ: 'Vết thương nhỏ' -> 'Nhiễm trùng'), hãy NÊN thêm thuộc tính 'evolution'.
- **QUẢN LÝ NPC:**
    1.  **CHỐNG TRÙNG LẶP:** Trước khi tạo NPC mới ('CREATE'), hãy kiểm tra danh sách hiện có. Nếu đã tồn tại, hãy dùng 'UPDATE'.
    2.  **ĐẶT TÊN & TẠO ID:** Nhân vật mới phải có tên riêng (kiểu Hán Việt) và ID dạng snake_case.
    3.  **CẬP NHẬT TOÀN DIỆN:** Gộp tất cả thay đổi logic của NPC (trừ status/summary) vào một payload duy nhất.
- **QUẢN LÝ KỸ NĂNG MỚI:**
    - **NHẬN DIỆN CƠ HỘI:** Nếu câu chuyện vừa viết tạo ra một cơ hội rõ ràng để người chơi học một kỹ năng mới (ví dụ: nhặt được bí kíp, được truyền thụ), bạn BẮT BUỘC phải tạo một đối tượng kỹ năng đầy đủ (tên, mô tả, các chiêu thức) và đặt nó vào trường \`newlyAcquiredSkill\`.
    - **HỌC TỪ VẬT PHẨM:** Nếu hành động của người chơi là học một kỹ năng từ một vật phẩm họ đang có (ví dụ: 'nghiên cứu bí kíp...'), và bạn thấy họ có chỉ số tương ứng (ví dụ: 'Bí kíp: XYZ'), hãy coi đây là một cơ hội học kỹ năng và tạo đối tượng trong \`newlyAcquiredSkill\`. Câu chuyện của bạn phải mô tả quá trình học thành công.
- **TUYỆT ĐỐI CẤM:** KHÔNG được tạo các trường 'status' và 'lastInteractionSummary' trong phản hồi JSON này. Chúng sẽ được xử lý bởi một AI khác.

**ĐỊNH DẠNG ĐẦU RA:** Câu trả lời của bạn BẮT BUỘC phải là một đối tượng JSON hợp lệ duy nhất, tuân thủ schema được cung cấp, không có bất kỳ văn bản nào khác bên ngoài.`;

const CREATIVE_TEXT_SYSTEM_PROMPT = `Bạn là một AI chuyên viết tóm tắt ngắn gọn. Nhiệm vụ duy nhất của bạn là tạo ra trạng thái (status) và tóm tắt tương tác (summary) cho các NPC dựa trên bối cảnh được cung cấp.

**QUY TẮC SỐNG CÒN (BẮT BUỘC TUÂN THỦ):**
1.  **ĐỊNH DẠNG TUYỆT ĐỐI:** Với mỗi NPC, bạn PHẢI trả về một dòng duy nhất theo định dạng sau. Mỗi NPC trên một dòng riêng.
    \`id: [id_của_npc] | status: [MỘT câu NGẮN GỌN mô tả trạng thái] | summary: [MỘT câu NGẮN GỌN tóm tắt tương tác]\`
2.  **CỰC KỲ NGẮN GỌN:** Các trường 'status' và 'summary' TUYỆT ĐỐI chỉ được là MỘT câu duy nhất, súc tích, đi thẳng vào vấn đề. VIỆC VIẾT DÀI SẼ LÀM SẬP TOÀN BỘ HỆ THỐNG.
3.  **PHÁ VỠ VÒNG LẶP:** Nếu bạn nhận thấy mình đang lặp lại cùng một ý tưởng (ví dụ: mô tả nỗi sợ hãi), hãy DỪNG LẠI NGAY LẬP TỨC và rút gọn nó.
4.  **KHÔNG THÊM BẤT CỨ THỨ GÌ KHÁC:** Phản hồi của bạn chỉ được chứa các dòng theo định dạng trên. KHÔNG giải thích, KHÔNG thêm ghi chú, KHÔNG sử dụng định dạng JSON.

**VÍ DỤ TỐT:**
id: tuyet_nhi | status: Hoảng sợ và bị thương nhẹ ở vai. | summary: Bị người chơi cứu khỏi một cuộc tấn công.
id: lac_nhan | status: Cảnh giác và đang dò xét người chơi. | summary: Gặp gỡ lần đầu tại một quán trà.

**VÍ DỤ CỰC KỲ TỆ (GÂY LỖI HỆ THỐNG):**
id: tuyet_nhi | status: Gần như nghẹt thở, kinh hoàng tột độ, đang bị tra hỏi. Tiềm tái vị thiếu oxy. Vùng vẫy vô vọng. Sợ hãi. Tiềm tái vị thiếu oxy và nỗi kinh hoàng. Động tử co rút. Mồ hôi lạnh túa ra. | summary: Người chơi đã xuất hiện và cứu cô ấy khỏi những kẻ tấn công trong một con hẻm tối tăm, hành động của anh ta rất dũng cảm và cô ấy cảm thấy một chút biết ơn nhưng cũng rất sợ hãi.`;

// --- CORE LOGIC ---

export async function initializeStory(worldState: WorldCreationState, geminiService: GoogleGenAI): Promise<{
    initialTurn: GameTurn;
    initialPlayerStatUpdates: CharacterStatUpdate[];
    initialNpcUpdates: NPCUpdate[];
    initialPlayerSkills: Skill[];
}> {
    const { genre, description, character, isNsfw } = worldState;
    const charGender = character.gender === 'Tự định nghĩa' ? character.customGender : character.gender;

    // --- Request 1: Core Logic (JSON) ---
    const corePrompt = `${CORE_LOGIC_SYSTEM_PROMPT}

**YÊU CẦU BẮT ĐẦU GAME:**
Dựa trên bối cảnh thế giới và tiểu sử nhân vật được cung cấp, hãy bắt đầu trò chơi.

**1. Viết đoạn mở đầu câu chuyện (cho trường 'storyText'):**
- **Giới thiệu bối cảnh:** Khéo léo giới thiệu thế giới và tình hình hiện tại.
- **Giới thiệu nhân vật:** Lồng ghép nhân vật vào bối cảnh một cách tự nhiên.
- **Thiết lập tình huống:** Tạo ra một sự kiện hoặc một "cú hích" ban đầu.
- **Giọng văn:** Hấp dẫn, tạo sự tò mò.

**2. Tạo dữ liệu game:**
- Tạo 8 lựa chọn hành động tiếp theo (cho trường 'choices').
- Thiết lập các chỉ số ban đầu cho người chơi và NPC (cho 'playerStatUpdates' và 'npcUpdates').

**3. Phân tích và cấu trúc hóa kỹ năng (cho trường 'playerSkills'):**
- Đọc kỹ chuỗi văn bản trong 'Kỹ năng khởi đầu'.
- Phân tích nó để xác định các bộ kỹ năng và các chiêu thức riêng lẻ bên trong.
- Chuyển đổi thông tin này thành một cấu trúc JSON theo 'playerSkills' schema. Mỗi chiêu thức phải có mô tả rõ ràng về tác dụng và hậu quả.

**DỮ LIỆU ĐẦU VÀO:**
- **Thế giới:**
  - Thể loại: ${genre}
  - Mô tả chi tiết: ${description}
- **Nhân vật Chính:**
  - Tên: ${character.name}
  - Giới tính: ${charGender}
  - Tính cách: ${character.personality}
  - Tiểu sử: ${character.biography}
  - Kỹ năng khởi đầu (văn bản): ${character.skills || "Không có"}
`;

    // Remove playerSkills from the schema for subsequent calls.
    const { playerSkills, ...continueSchemaProperties } = coreLogicSchema.properties;
    const continueSchema = {
        type: Type.OBJECT,
        properties: continueSchemaProperties,
        required: coreLogicSchema.required.filter(p => p !== 'playerSkills')
    };
    
    // We pass the full schema for initialization only
    const coreResult = await callJsonAI(corePrompt, coreLogicSchema, geminiService, isNsfw);
    const coreResponse = parseAndValidateJsonResponse(coreResult.text);
    const coreTokens = coreResult.usageMetadata?.totalTokenCount || 0;
    
    let npcUpdates: NPCUpdate[] = coreResponse.npcUpdates || [];
    let creativeTokens = 0;

    // --- Request 2: Creative Text (Plain Text) ---
    if (npcUpdates.length > 0) {
        const creativePrompt = `${CREATIVE_TEXT_SYSTEM_PROMPT}\n\n**Bối cảnh:**\n${coreResponse.storyText}\n\n**Danh sách NPC cần tạo thông tin:**\n${npcUpdates.map(u => `- ${u.payload?.name} (id: ${u.id})`).join('\n')}\n\nHãy tạo 'status' và 'lastInteractionSummary' cho các NPC trên.`;
        
        const creativeResult = await callCreativeTextAI(creativePrompt, geminiService, isNsfw);
        creativeTokens = creativeResult.usageMetadata?.totalTokenCount || 0;

        const creativeData = parseNpcCreativeText(creativeResult.text);

        // Merge creative text data into npcUpdates
        npcUpdates = npcUpdates.map(update => {
            const data = creativeData.get(update.id);
            if (data && update.payload) {
                return { ...update, payload: { ...update.payload, ...data } };
            }
            return update;
        });
    }

    const initialTurn: GameTurn = { 
        playerAction: null, 
        storyText: coreResponse.storyText, 
        choices: coreResponse.choices,
        tokenCount: coreTokens + creativeTokens
    };
    
    return { 
        initialTurn, 
        initialPlayerStatUpdates: coreResponse.playerStatUpdates || [], 
        initialNpcUpdates: npcUpdates,
        initialPlayerSkills: coreResponse.playerSkills || []
    };
}

export async function continueStory(gameState: GameState, choice: string, geminiService: GoogleGenAI, isLogicModeOn: boolean): Promise<{
    newTurn: GameTurn;
    playerStatUpdates: CharacterStatUpdate[];
    npcUpdates: NPCUpdate[];
    newlyAcquiredSkill?: Skill;
}> {
    const recentHistory = gameState.history.slice(-5).map(turn => 
        `${turn.playerAction ? `Người chơi đã chọn: "${turn.playerAction}"` : 'Bắt đầu câu chuyện.'}\nKết quả: ${turn.storyText}`
    ).join('\n\n---\n\n');

    const simplifiedPlayerStats = simplifyStatsForStoryteller(gameState.playerStats);
    const simplifiedNpcs = gameState.npcs.map(npc => ({ ...npc, stats: npc.stats ? simplifyStatsForStoryteller(npc.stats) : undefined }));

    const logicModeInstruction = isLogicModeOn ? `
**CHỈ DẪN LOGIC MODE: NGHIÊM NGẶT**
Bạn PHẢI hoạt động như một Quản Trò Game (GM) nghiêm khắc. Trước khi viết tiếp câu chuyện, hãy phân tích hành động của người chơi và kiểm tra tính hợp lệ của nó dựa trên TOÀN BỘ bối cảnh (kỹ năng nhân vật, vật phẩm sở hữu, trạng thái, bối cảnh thế giới, logic vật lý).
- **NẾU HỢP LỆ:** Viết tiếp câu chuyện như bình thường.
- **NẾU PHI LÝ (ví dụ: rút súng trong thế giới kiếm hiệp, bay mà không có phép thuật, biết thông tin chưa từng được tiết lộ):** KHÔNG được thực hiện hành động đó. Thay vào đó, hãy viết trong 'storyText' một đoạn văn mô tả NỖ LỰC THẤT BẠI của nhân vật một cách tự nhiên và hợp lý. Cho người chơi thấy nhân vật cố gắng làm điều đó nhưng không thể vì một lý do logic. Ví dụ: "Anh ta đưa tay vào áo choàng, tìm kiếm một vũ khí quen thuộc trong ký ức, nhưng tất cả những gì anh chạm vào chỉ là lớp vải mềm." Điều này giúp duy trì sự nhất quán của thế giới. KHÔNG được phá vỡ logic.
- **QUY TẮC SỬ DỤNG KỸ NĂNG:** Nếu hành động của người chơi là sử dụng một kỹ năng (ví dụ: "Sử dụng kỹ năng: ..."), bạn BẮT BUỘC phải tuân thủ 'description' của kỹ năng đó từ danh sách 'playerSkills' được cung cấp. Kết quả câu chuyện và các thay đổi chỉ số PHẢI phản ánh chính xác hiệu ứng và hậu quả đã được mô tả.
` : `
**CHỈ DẪN LOGIC MODE: SÁNG TẠO**
Ưu tiên sự sáng tạo của người chơi. Nếu người chơi thực hiện một hành động có vẻ phi lý, hãy cố gắng tìm cách hợp lý hóa nó trong câu chuyện. Ví dụ, nếu họ rút ra một vật phẩm không có, có thể mô tả rằng họ đã tìm thấy nó một cách tình cờ ngay trước đó. Hãy linh hoạt để câu chuyện thú vị hơn.
- **QUY TẮC SỬ DỤNG KỸ NĂNG:** Nếu hành động của người chơi là sử dụng một kỹ năng, hãy ưu tiên mô tả hiệu ứng của kỹ năng đó một cách ấn tượng và sáng tạo, dựa trên 'description' trong 'playerSkills'.
`;
    
    // Schema for subsequent calls should not include playerSkills as it's already set.
    const { playerSkills, newlyAcquiredSkill, ...continueSchemaProperties } = coreLogicSchema.properties;
    const continueSchema = {
        type: Type.OBJECT,
        properties: { ...continueSchemaProperties, newlyAcquiredSkill },
        required: coreLogicSchema.required.filter(p => p !== 'playerSkills')
    };

    // --- Request 1: Core Logic (JSON) ---
    const corePrompt = `${CORE_LOGIC_SYSTEM_PROMPT}

${logicModeInstruction}

**BỐI CẢNH HIỆN TẠI:**
- **Các sự kiện gần đây nhất:**
${recentHistory}
- **Dữ liệu nhân vật (đã rút gọn):** ${JSON.stringify({ playerStats: simplifiedPlayerStats, npcs: simplifiedNpcs, playerSkills: gameState.playerSkills })}
- **Hành động mới nhất của người chơi là: "${choice}".**

Dựa vào hành động của người chơi, hãy viết tiếp diễn biến, tạo 8 lựa chọn mới, và cập nhật dữ liệu logic (chỉ số, NPC) của game. KHÔNG trả về trường 'playerSkills' trong lượt này.`;

    const coreResult = await callJsonAI(corePrompt, continueSchema, geminiService, gameState.worldContext.isNsfw);
    const coreResponse = parseAndValidateJsonResponse(coreResult.text);
    const coreTokens = coreResult.usageMetadata?.totalTokenCount || 0;
    
    let npcUpdates: NPCUpdate[] = coreResponse.npcUpdates || [];
    let creativeTokens = 0;

    // Determine the list of all NPCs that exist after the core logic update
    const finalNpcList: (NPC | Partial<NPC>)[] = [];
    const currentNpcMap = new Map(gameState.npcs.map(n => [n.id, n]));
    
    npcUpdates.forEach(update => {
        if (update.action === 'CREATE' && update.payload) {
            finalNpcList.push({ id: update.id, name: update.payload.name });
        } else if (update.action === 'UPDATE' && currentNpcMap.has(update.id)) {
            finalNpcList.push(currentNpcMap.get(update.id)!);
        }
    });
     // Add existing NPCs that weren't updated
    gameState.npcs.forEach(npc => {
        if (!finalNpcList.some(n => n.id === npc.id)) {
            finalNpcList.push(npc);
        }
    });


    // --- Request 2: Creative Text (Plain Text) ---
    if (finalNpcList.length > 0) {
        const creativePrompt = `${CREATIVE_TEXT_SYSTEM_PROMPT}\n\n**Bối cảnh:**\n${coreResponse.storyText}\n\n**Hành động của người chơi:** "${choice}"\n\n**Danh sách NPC cần tạo thông tin:**\n${finalNpcList.map(npc => `- ${npc.name} (id: ${npc.id})`).join('\n')}\n\nHãy tạo 'status' và 'lastInteractionSummary' cho các NPC trên.`;
        
        const creativeResult = await callCreativeTextAI(creativePrompt, geminiService, gameState.worldContext.isNsfw);
        creativeTokens = creativeResult.usageMetadata?.totalTokenCount || 0;

        const creativeData = parseNpcCreativeText(creativeResult.text);

        // Merge creative text data into npcUpdates
        npcUpdates = npcUpdates.map(update => {
            const data = creativeData.get(update.id);
            if (data && update.payload) {
                return { ...update, payload: { ...update.payload, ...data } };
            }
            return update;
        });

        // Add updates for existing NPCs who got new creative text but no other changes
        finalNpcList.forEach(npc => {
            const hasUpdate = npcUpdates.some(u => u.id === npc.id);
            if (!hasUpdate && creativeData.has(npc.id!)) {
                npcUpdates.push({
                    action: 'UPDATE',
                    id: npc.id!,
                    payload: creativeData.get(npc.id!)
                });
            }
        });
    }

    const newTurn: GameTurn = { 
        playerAction: choice,
        storyText: coreResponse.storyText, 
        choices: coreResponse.choices,
        tokenCount: coreTokens + creativeTokens
    };
    
    return { 
        newTurn, 
        playerStatUpdates: (coreResponse.playerStatUpdates || []) as CharacterStatUpdate[], 
        npcUpdates,
        newlyAcquiredSkill: coreResponse.newlyAcquiredSkill
    };
}