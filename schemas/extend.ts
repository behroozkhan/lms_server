import { gql } from "graphql-tag"
import { mergeSchemas } from "@graphql-tools/schema"
import axios from "axios";

const GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";
const API_KEY = process.env.GEMINI_API_KEY;


export const extendGraphqlSchema = (schema: any) => 
    mergeSchemas({
        schemas: [schema],
        typeDefs: gql`
        type RegisterResponse {
        user:User
        }

        type PodcastRecommendation{
        id:ID!
        title:String!
        category:String!
        video_uri:String
        artwork:String
        lyricist:String
        type:String!
        audio_uri:String
        artist:ArtistInfo
        isFavourite:Boolean!
        }

        type ArtistInfo {
        id:ID
        name:String!
        bio:String
        photo:String
        }

        extend type Mutation {
        registerUser (
        name:String!
        email:String!
        password:String!
        ): RegisterResponse
        }

        extend type Query {
        getRecommendedPodcasts(userId:ID!): [PodcastRecommendation]
        }

        `,
        resolvers: {
            Mutation: {
                registerUser: async (root, { name, email, password }, context) => {
                    const existingUser = await context.db.User.findOne({
                        where: { email },
                    });

                    if (existingUser) {
                        throw new Error("User already exists with this email.")
                    }

                    const newUser = await context.db.User.createOne({
                        data: { name, email, password },
                    });
                    return { user: newUser };
                }, // registerUser end brackets

            }, //mutation end bracket

            Query: {
                getRecommendedPodcasts: async (_, { userId }, context) => {
                    try {
                        const user = await context.db.User.findOne({
                            where: { id: userId },
                            query: "id favoritePodcasts {id title category}",
                        });
                        if (!user) throw new Error("User not found");

                        const favoritePodcasts = user.favoritePodcasts || [];
                        const favoriteCategories = [
                            ...new Set(favoritePodcasts.map((p: any) => p.category)),
                        ];

                        const allPodcasts = await context.db.podcast.findMany({
                            Query: `
                            id
                            title
                            category
                            video_uri
                            artwork
                            lyricist
                            type
                            audio_uri
                            artist {
                            id
                            name
                            bio
                            photo
                            }
                            `,
                        });

                        const favoritePodcastIds = favoritePodcasts.map((p: any) => p.id);
                        const availablepodcasts = allPodcasts.filter(
                            (p: any) => !favoritePodcastIds.include(p.id)
                        );

                        if (availablepodcasts.length === 0) {
                            return [];
                        }

                        const prompt = `
                        You are an AI podcast recommendation system.
                        the user has listened to these categories: ${favoriteCategories?.length ?
                                favoriteCategories?.join(", ") : "None"
                            }.

                        From the following available podcast, suggest 3 that match thier interest s:
                        ${availablepodcasts?.length ?
                                availablepodcasts.map((p: any) => `${p.title} (category: ${p?.category},Artist:${p?.artist?.name})`)
                                    .join("\n") : "No podcasts available"
                            }
                        Return only the titles in this JSON format:
                        {
                        "recommedation": ["Title 1","Title 2","Title 3"]}
                        `;


                        const response = await axios.post(
                            `${GEMINI_API_URL}?key=${API_KEY}`,
                            {
                                contents: [
                                    {
                                        parts: [{ text: prompt }],
                                    },
                                ],
                            },
                            {
                                headers: { "Content-Type": "application/json" },
                            }
                        );

                        const aiResponse = response.data.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
                        const jsonMatch = aiResponse.match(/```json\n([\s\S]*?)\n```/);

                        if (!jsonMatch) {
                            throw new Error("AI response does not contain JSON.");
                        }

                        const jsonString = jsonMatch[1];
                        const { recommendations } = JSON.parse(jsonString);

                        if (!Array.isArray(recommendations)) {
                            throw new Error("Invalid AI response format");
                        };

                        const matchedPodcasts = allPodcasts.filter((p: any) => recommendations.includes(p.title));

                        const podcastWithArtist = matchedPodcasts?.map((podcast: any) => {
                            return {
                                ...podcast,
                                artist: {
                                    bio: "AI Genrated Suggestions from your favourite and  similar to podcastt that you used to watch.",
                                    id: 123,
                                    name: "AI Generate",
                                    photo: "https://t4.ftcdn.net/jpg/03/23/82/99/360_F_323829966_H32wLhoouiPinJ66KyggCvqQ2dFPuuQ1.jpg",
                                }
                            }
                        })

                        return podcastWithArtist;

                    } catch (error) {
                        console.log("Error in AI Podcast Recommendation:", error);
                        throw new Error("Failed to get recommendations.");
                    }
                }
            }
        } //  resolver end brackets 


    });
